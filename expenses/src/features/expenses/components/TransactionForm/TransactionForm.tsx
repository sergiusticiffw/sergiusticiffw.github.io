import React, { useEffect, useMemo } from 'react';
import { useExpenseData } from '@stores/expenseStore';
import { useSettingsCurrency } from '@stores/settingsStore';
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
  const { dataDispatch } = useExpenseData();
  const currency = useSettingsCurrency();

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
          label={t('transactionForm.amount')}
          value={formState.field_amount}
          onChange={handleChange}
          required
          placeholder={t('form.amountPlaceholder')}
          step={0.01}
          inputMode="decimal"
          isValid={getFieldValidation('field_amount', formState)}
          ariaLabel={t('transactionForm.amount')}
          hint={t('transactionForm.amountHint', { currency })}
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
