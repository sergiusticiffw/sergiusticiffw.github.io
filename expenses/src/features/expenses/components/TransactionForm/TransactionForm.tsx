import React, { useEffect, useMemo } from 'react';
import { useExpenseData } from '@stores/expenseStore';
import { useLocalization } from '@shared/context/localization';
import { getCategories } from '@shared/utils/constants';
import { getSuggestionTranslationKey } from '@shared/utils/utils';
import { useFormSubmit } from '@shared/hooks/useFormSubmit';
import { useFormValidation } from '@shared/hooks/useFormValidation';
import { useTags, normalizeTag } from '@shared/hooks/useTags';
import { FormField, Loader } from '@shared/components/Common';
import TagChips from '@shared/components/Common/TagChips';
import { BTN_SUBMIT_CLASS } from '@shared/utils/layoutClasses';
import { localTodayString } from '@shared/utils/localDate';
import { FiPlus, FiEdit2 } from 'react-icons/fi';
import { activeTags } from '../../../../tags/catalog';
import { useTagCatalog } from '../../../../tags/store';
import { useTripsEnabled } from '@stores/settingsStore';
import {
  LOCATION_FIELD,
  hasCoordinates,
  locationText,
  parseLocation,
} from '@features/location/model';
import { useItemLocation } from '@features/location/useItemLocation';
import { LocationField, TripChips } from '@features/location/LocationField';
import { suggestFromPlace } from '@features/location/suggest';

interface TransactionFormProps {
  formType: 'add' | 'edit';
  values: any;
  onSuccess: () => void;
  hideSubmitButton?: boolean;
  onFormReady?: (submitHandler: () => void, isSubmitting: boolean) => void;
}

const TransactionForm: React.FC<TransactionFormProps> = ({
  formType,
  values,
  onSuccess,
  hideSubmitButton = false,
  onFormReady,
}) => {
  const { t } = useLocalization();
  const { data, dataDispatch } = useExpenseData();
  const tripsEnabled = useTripsEnabled();
  const locationRef = React.useRef<import('@features/location/model').ItemLocation | undefined>(undefined);
  const [nearbyDismissed, setNearbyDismissed] = React.useState(false);

  const initialState = {
    field_amount: '',
    field_date: localTodayString(),
    field_category: '',
    field_description: '',
  };

  // Get localized categories
  const localizedCategories = getCategories();

  const validationRules = {
    field_amount: {
      required: true,
      custom: (value: string) => {
        const amount = parseFloat(value);
        return !isNaN(amount) && amount !== 0;
      },
    },
    field_date: {
      required: true,
      custom: (value: string) => new Date(value) <= new Date(),
    },
    field_category: {
      required: true,
    },
    field_description: {
      required: true,
    },
  };

  const { getFieldValidation } = useFormValidation(validationRules);

  const {
    formState,
    setFormState,
    isSubmitting,
    handleChange: baseHandleChange,
    handleSubmit,
  } = useFormSubmit({
    formType,
    initialState,
    values,
    nodeType: 'transaction',
    onSuccess,
    dataDispatch,
    buildNodeData: (state) => ({
      title: [state.field_date],
      field_amount: [state.field_amount],
      field_category: [state.field_category],
      field_date: [state.field_date],
      field_description: [state.field_description],
      ...(tripsEnabled &&
      (locationRef.current ||
        (formType === 'edit' && Boolean(parseLocation(values?.loc))))
        ? {
            [LOCATION_FIELD]: locationRef.current
              ? [locationText(locationRef.current)]
              : [],
          }
        : {}),
    }),
    successMessageKeys: {
      add: 'notification.transactionAdded',
      edit: 'notification.transactionUpdated',
    },
    validate: (state) => {
      const amount = parseFloat(String(state.field_amount));
      if (isNaN(amount) || amount === 0) return 'ux.invalidAmount';
      if (!state.field_date) return 'ux.dateRequired';
      if (!state.field_category) return 'ux.categoryRequired';
      return null;
    },
  });

  const catalog = useTagCatalog();
  const itemLocation = useItemLocation({
    formType,
    date: formState.field_date,
    initialLoc: values?.loc,
    enabled: tripsEnabled,
    allowTrips: true,
  });
  locationRef.current = itemLocation.location;

  const nearbySuggestion = useMemo(() => {
    if (
      !tripsEnabled ||
      formType !== 'add' ||
      nearbyDismissed ||
      !hasCoordinates(itemLocation.location)
    ) {
      return null;
    }
    const found = suggestFromPlace(
      data.raw,
      itemLocation.location!.lat as number,
      itemLocation.location!.lng as number
    );
    if (!found) return null;
    // Skip when the user already picked this exact category (and tag if present).
    const sameCat = formState.field_category === found.category;
    const hasSuggestedTag =
      !found.tag ||
      new RegExp(`#${found.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
        formState.field_description || ''
      );
    if (sameCat && hasSuggestedTag) return null;
    // Never fight a different category the user explicitly picked.
    if (formState.field_category && !sameCat) return null;
    return found;
  }, [
    tripsEnabled,
    formType,
    nearbyDismissed,
    itemLocation.location,
    data.raw,
    formState.field_category,
    formState.field_description,
  ]);

  const applyNearbySuggestion = () => {
    if (!nearbySuggestion) return;
    const desc = (formState.field_description || '').trim();
    const tagToken = nearbySuggestion.tag ? `#${nearbySuggestion.tag}` : '';
    const alreadyHasTag =
      !tagToken ||
      new RegExp(
        `${tagToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
        'i'
      ).test(desc);
    const nextDesc =
      tagToken && !alreadyHasTag ? (desc ? `${desc} ${tagToken}` : tagToken) : desc;
    setFormState({
      ...formState,
      field_category: formState.field_category || nearbySuggestion.category,
      field_description: nextDesc,
    });
    setNearbyDismissed(true);
  };

  // If adding a new entry and user switches away from Travel ('11'), clear any selected trip.
  useEffect(() => {
    if (formType === 'add' && formState.field_category !== '11' && itemLocation.selectedTripId) {
      itemLocation.setTripId(undefined);
    }
  }, [formType, formState.field_category, itemLocation]);

  const chipTrips = useMemo(() => {
    if (!tripsEnabled) return [];
    const isTravel = formState.field_category === '11';
    // Only show trip chips for Travel expenses (or on edit if a trip is already attached so it can be removed).
    if (!isTravel) {
      if (formType === 'edit' && itemLocation.selectedTripId) {
        const current = itemLocation.allTrips.find(
          (trip) => trip.id === itemLocation.selectedTripId
        );
        return current ? [current] : [];
      }
      return [];
    }
    // For Travel expenses, put date-matching trips first, then other visible trips so the user can pick manually.
    const seen = new Set<string>();
    const list: typeof itemLocation.allTrips = [];
    for (const trip of itemLocation.matchingTrips) {
      if (!seen.has(trip.id)) {
        seen.add(trip.id);
        list.push(trip);
      }
    }
    if (itemLocation.selectedTripId && !seen.has(itemLocation.selectedTripId)) {
      const selected = itemLocation.allTrips.find(
        (trip) => trip.id === itemLocation.selectedTripId
      );
      if (selected) {
        seen.add(selected.id);
        list.unshift(selected);
      }
    }
    for (const trip of itemLocation.allTrips) {
      if (list.length >= 6) break;
      if (!seen.has(trip.id)) {
        seen.add(trip.id);
        list.push(trip);
      }
    }
    return list;
  }, [
    tripsEnabled,
    formType,
    itemLocation.matchingTrips,
    itemLocation.selectedTripId,
    itemLocation.allTrips,
    formState.field_category,
  ]);
  // Get suggestions for current category (memoized to prevent infinite loops)
  const category = formState.field_category || values.field_category || '';
  const categorySuggestions = useMemo(() => {
    if (!category) return [];
    return activeTags(catalog, category);
  }, [category, catalog]);

  // Use tags hook for tag management
  const {
    selectedTags,
    handleTagClick: handleTagClickInternal,
    isTagSelected,
  } = useTags({
    suggestions: categorySuggestions,
    description: formState.field_description,
    formType,
    normalizeTag,
  });

  // Create display map for normalized tags
  const tagDisplayMap: Record<string, string> = {};
  categorySuggestions.forEach((suggestion) => {
    const normalized = normalizeTag(suggestion);
    tagDisplayMap[normalized] = suggestion;
  });

  // Extended handleChange
  const handleChange = (
    event: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => {
    baseHandleChange(event);
  };

  // Handle tag click and update form state
  const handleTagClick = (tag: string) => {
    const newDescription = handleTagClickInternal(tag);
    setFormState({
      ...formState,
      field_description: newDescription,
    });
  };

  // Get translated label for suggestion
  const getSuggestionLabel = (suggestion: string): string => {
    const translationKey = getSuggestionTranslationKey(suggestion, category);
    const translated = t(translationKey);
    // If translation key doesn't exist, return original suggestion
    return translated !== translationKey ? translated : suggestion;
  };

  // Expose form submit handler and state to parent if needed
  useEffect(() => {
    if (onFormReady) {
      onFormReady(() => {
        const form = document.querySelector(
          `.transaction-form-${formType}`
        ) as HTMLFormElement;
        if (form) {
          form.requestSubmit();
        }
      }, isSubmitting);
    }
  }, [onFormReady, isSubmitting, formType]);

  return (
    <div className="transaction-form-container">
      <form
        id={`transaction-form-${formType}`}
        className={`transaction-form transaction-form-${formType}`}
        onSubmit={handleSubmit}
      >
        <FormField
          name="field_amount"
          type="number"
          className="amount-hero"
          label={t('transactionForm.amount')}
          value={formState.field_amount}
          onChange={handleChange}
          required
          placeholder={t('form.amountPlaceholder')}
          step={0.01}
          inputMode="decimal"
          isValid={getFieldValidation('field_amount', formState)}
          ariaLabel={t('transactionForm.amount')}
        />

        <FormField
          name="field_date"
          type="date"
          label={t('transactionForm.date')}
          value={formState.field_date}
          onChange={handleChange}
          required
          isValid={getFieldValidation('field_date', formState)}
          ariaLabel={t('transactionForm.date')}
        />
        <div className="form-group required">
          <label htmlFor="field_category">
            {t('transactionForm.category')}
          </label>
          <div className="input-wrapper">
            <select
              id="field_category"
              required
              name="field_category"
              value={formState.field_category}
              onChange={handleChange}
              aria-label={t('transactionForm.category')}
              className={`form-input ${getFieldValidation('field_category', formState) ? 'valid' : ''}`}
            >
              <option value="">{t('form.selectCategory')}</option>
              {localizedCategories.map((category, id) => (
                <option key={id} value={category.value}>
                  {category.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <FormField
          name="field_description"
          type="text"
          multiline
          label={t('transactionForm.description')}
          value={formState.field_description}
          onChange={handleChange}
          placeholder={t('transactionForm.description')}
          isValid={getFieldValidation('field_description', formState)}
          ariaLabel={t('transactionForm.description')}
        />

        {/* Transaction Tags */}
        <TagChips
          suggestions={categorySuggestions}
          selectedTags={selectedTags}
          onTagClick={handleTagClick}
          isTagSelected={isTagSelected}
          getTagLabel={getSuggestionLabel}
          normalizeTag={normalizeTag}
          translationKey="suggestions.title"
        />

        {tripsEnabled && (
          <>
            <TripChips
              trips={chipTrips}
              selectedTripId={itemLocation.selectedTripId}
              onSelect={itemLocation.setTripId}
            />
            <LocationField
              location={itemLocation.location}
              status={itemLocation.status}
              autoEnabled={itemLocation.autoEnabled}
              manualEnabled={itemLocation.manualEnabled}
              allowGpsRefresh={
                formType === 'add' &&
                String(formState.field_date || '').slice(0, 10) ===
                  localTodayString()
              }
              onManualChange={itemLocation.setManualPlace}
              onClear={itemLocation.clearPlace}
              onRetryGps={itemLocation.retryGps}
            />
            {nearbySuggestion && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_10%,transparent)] px-3 py-2 text-xs">
                <span className="min-w-0 truncate text-app-primary">
                  {t('location.nearbyHint')
                    .replace(
                      '{category}',
                      localizedCategories.find(
                        (c) => c.value === nearbySuggestion.category
                      )?.label || nearbySuggestion.category
                    )
                    .replace(
                      '{tag}',
                      nearbySuggestion.tag ? ` #${nearbySuggestion.tag}` : ''
                    )}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={applyNearbySuggestion}
                    className="cursor-pointer rounded-lg border-0 bg-[var(--color-app-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-btn-on-accent)]"
                  >
                    {t('location.nearbyApply')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNearbyDismissed(true)}
                    aria-label={t('common.clear')}
                    className="cursor-pointer rounded-lg border-0 bg-transparent px-1.5 py-1 text-[11px] text-app-muted hover:text-app-primary"
                  >
                    ×
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {!hideSubmitButton && (
          <div className="sticky bottom-0 left-0 right-0 z-10 bg-[var(--color-app-bg)] pt-3">
            <button
              type="submit"
              className={BTN_SUBMIT_CLASS}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <Loader variant="on-button" />
              ) : (
                <>
                  {formType === 'add' ? <FiPlus /> : <FiEdit2 />}
                  <span>
                    {formType === 'add'
                      ? t('transactionForm.title')
                      : t('transactionForm.editTitle')}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default TransactionForm;
