import React, { useMemo } from 'react';
import { useExpenseData } from '@stores/expenseStore';
import { useLocalization } from '@shared/context/localization';
import { useFormSubmit } from '@shared/hooks/useFormSubmit';
import { useFormValidation } from '@shared/hooks/useFormValidation';
import { useTags } from '@shared/hooks/useTags';
import { FormField, Loader } from '@shared/components/Common';
import { BTN_SUBMIT_CLASS } from '@shared/utils/layoutClasses';
import { localTodayString } from '@shared/utils/localDate';
import TagChips from '@shared/components/Common/TagChips';
import { INCOME_TAG_KEY, activeTags } from '../../../../tags/catalog';
import { useTagCatalog } from '../../../../tags/store';
import { useTripsEnabled } from '@stores/settingsStore';
import {
  LOCATION_FIELD,
  locationText,
  parseLocation,
  type ItemLocation,
} from '@features/location/model';
import { useItemLocation } from '@features/location/useItemLocation';
import { LocationField } from '@features/location/LocationField';

interface IncomeFormProps {
  formType: 'add' | 'edit';
  values: {
    nid?: string;
    field_amount: string;
    field_date: string;
    field_description: string;
    loc?: unknown;
  };
  onSuccess: () => void;
  hideSubmitButton?: boolean;
  onFormReady?: (submitHandler: () => void, isSubmitting: boolean) => void;
}

const IncomeForm: React.FC<IncomeFormProps> = ({
  formType,
  values,
  onSuccess,
  hideSubmitButton = false,
  onFormReady,
}) => {
  const { t } = useLocalization();
  const { dataDispatch } = useExpenseData();
  const tripsEnabled = useTripsEnabled();
  const locationRef = React.useRef<ItemLocation | undefined>(undefined);

  const initialState = {
    field_amount: '',
    field_date: localTodayString(),
    field_description: '',
  };

  const validationRules = {
    field_amount: {
      required: true,
      custom: (value: string) =>
        !isNaN(parseFloat(value)) && parseFloat(value) > 0,
    },
    field_date: {
      required: true,
      custom: (value: string) => new Date(value) <= new Date(),
    },
    field_description: {
      required: true,
    },
  };

  const { getFieldValidation } = useFormValidation(validationRules);

  const { formState, isSubmitting, handleChange, handleSubmit, setFormState } =
    useFormSubmit({
      formType,
      initialState,
      values,
      nodeType: 'incomes',
      onSuccess,
      dataDispatch,
      buildNodeData: (state) => ({
        title: [state.field_date],
        field_amount: [state.field_amount],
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
        add: 'notification.incomeAdded',
        edit: 'notification.incomeUpdated',
      },
      validate: (state) => {
        const amount = parseFloat(String(state.field_amount));
        if (isNaN(amount) || amount <= 0) return 'ux.invalidIncomeAmount';
        if (!state.field_date) return 'ux.dateRequired';
        return null;
      },
    });

  const catalog = useTagCatalog();
  const itemLocation = useItemLocation({
    formType,
    date: formState.field_date,
    initialLoc: values?.loc,
    enabled: tripsEnabled,
    allowTrips: false,
  });
  locationRef.current = itemLocation.location;
  const incomeTags = useMemo(
    () => activeTags(catalog, INCOME_TAG_KEY),
    [catalog]
  );

  // Use tags hook for tag management
  const {
    selectedTags,
    handleTagClick: handleTagClickInternal,
    isTagSelected,
  } = useTags({
    suggestions: incomeTags,
    description: formState.field_description,
    formType,
  });

  // Handle tag click and update form state
  const handleTagClick = (tag: string) => {
    const newDescription = handleTagClickInternal(tag);
    setFormState({
      ...formState,
      field_description: newDescription,
    });
  };

  // Expose form submit handler and state to parent if needed
  React.useEffect(() => {
    if (onFormReady) {
      onFormReady(() => {
        const form = document.querySelector(
          `.income-form-${formType}`
        ) as HTMLFormElement;
        if (form) {
          form.requestSubmit();
        }
      }, isSubmitting);
    }
  }, [onFormReady, isSubmitting, formType]);

  return (
    <div className="income-form-container">
      <form
        id={`income-form-${formType}`}
        className={`income-form income-form-${formType}`}
        onSubmit={handleSubmit}
      >
        <FormField
          name="field_amount"
          type="number"
          className="amount-hero"
          label={t('incomeForm.amount')}
          value={formState.field_amount}
          onChange={handleChange}
          required
          step="0.01"
          min="0"
          inputMode="decimal"
          placeholder={t('form.amountPlaceholder')}
          isValid={getFieldValidation('field_amount', formState)}
          ariaLabel={t('incomeForm.amount')}
        />

        <FormField
          name="field_date"
          type="date"
          label={t('incomeForm.date')}
          value={formState.field_date}
          onChange={handleChange}
          required
          isValid={getFieldValidation('field_date', formState)}
          ariaLabel={t('incomeForm.date')}
        />

        <FormField
          name="field_description"
          type="text"
          label={t('incomeForm.description')}
          value={formState.field_description}
          onChange={handleChange}
          placeholder={t('incomeForm.enterDescription')}
          required
          isValid={getFieldValidation('field_description', formState)}
          ariaLabel={t('incomeForm.description')}
        />

        {/* Income Tags */}
        <TagChips
          suggestions={incomeTags}
          selectedTags={selectedTags}
          onTagClick={handleTagClick}
          isTagSelected={isTagSelected}
          getTagLabel={(tag) => t(`income.tags.${tag}`) || tag}
          translationKey="incomeForm.tags"
        />

        {tripsEnabled && (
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
              ) : formType === 'add' ? (
                t('common.add')
              ) : (
                t('common.save')
              )}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default IncomeForm;
