import type { TransactionOrIncomeItem } from '@shared/type/types';
import {
  ItemLocation,
  LOCATION_FIELD,
  locationText,
  parseLocation,
} from '@features/location/model';
import {
  getExpenseFromDB,
  isIndexedDBAvailable,
  isOnline,
  saveExpenseLocally,
} from '@shared/utils/indexedDB';
import { saveOffline, updateUILocally } from '@shared/utils/offlineAPI';
import { isWriteBlocked } from '../../crypto/encryptionState';
import { encodeNodeBody } from '../../crypto/nodeCodec';
import { getDataProvider } from '../../data';
import { Trip } from './model';

/** The place of an item without its trip. A country that only came from the trip is not a place. */
export const placeOf = (value: unknown): ItemLocation | undefined => {
  const location = parseLocation(value);
  if (!location || location.src === 'trip') return undefined;
  const place = { ...location };
  delete place.trip;
  return place;
};

export const withTrip = (
  place: ItemLocation | undefined,
  trip?: Trip
): ItemLocation | undefined => {
  if (!trip) return place;
  if (place) return { ...place, trip: trip.id };
  // With several countries there is no telling which one it was.
  const cc = trip.countries.length === 1 ? trip.countries[0] : undefined;
  return { v: 1, ...(cc ? { cc } : {}), src: 'trip', trip: trip.id };
};

/** Same request body as the edit form, with only the location changed. */
const formDataWith = (
  item: TransactionOrIncomeItem,
  location?: ItemLocation
) => ({
  type: item.type || 'transaction',
  title: [item.dt],
  field_amount: [item.sum],
  ...(item.type === 'transaction'
    ? { field_category: item.cat ? [item.cat] : [] }
    : {}),
  field_date: [item.dt],
  field_description: [item.dsc || ''],
  [LOCATION_FIELD]: location ? [locationText(location)] : [],
});

/** Puts expenses in the trip or takes them out, through the normal online/offline pipeline. */
export const assignToTrip = async (
  trip: Trip,
  changes: { id: string; inTrip: boolean }[],
  token: string,
  dataDispatch?: any,
  fallbackItems?: TransactionOrIncomeItem[]
): Promise<void> => {
  if (!changes.length) return;
  if (isWriteBlocked()) {
    throw new Error('write-blocked');
  }

  const provider = getDataProvider();
  provider.configure(token);

  for (const { id, inTrip } of changes) {
    const fromDb = isIndexedDBAvailable() ? await getExpenseFromDB(id) : null;
    const item: TransactionOrIncomeItem | undefined =
      fromDb || fallbackItems?.find((entry) => entry.id === id);
    if (!item) continue;

    const location = withTrip(placeOf(item.loc), inTrip ? trip : undefined);
    const node = formDataWith(item, location);
    const updatedItem: TransactionOrIncomeItem = {
      ...item,
      ...(location ? { loc: location } : {}),
    };
    if (!location) delete updatedItem.loc;

    const entityType = item.type === 'incomes' ? 'income' : 'expense';
    const url = `provider:update:${id}`;
    const encoded = await encodeNodeBody(node);

    if (isOnline() && encoded.kind === 'send') {
      const result = await provider.updateTransaction(id, encoded.body);
      if (result.success) {
        if (isIndexedDBAvailable()) {
          await saveExpenseLocally(updatedItem, false);
        }
        continue;
      }
    }

    if (isIndexedDBAvailable()) {
      await saveOffline(updatedItem, node, 'edit', entityType, url, 'PATCH');
    } else {
      throw new Error('Could not save trip expense changes.');
    }
  }

  if (dataDispatch && isIndexedDBAvailable()) {
    await updateUILocally(dataDispatch);
  }
};
