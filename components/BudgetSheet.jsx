import { useT } from '../context/LanguageContext'
import AmountSheet from './AmountSheet'

/**
 * Bottom sheet to set (or remove) the monthly budget (Settings → Monthly budget).
 * - `budget`: the current { amount, currency }, or null when none is set.
 * - `currency`: used for a new budget (the default currency from Settings).
 * - `onSave(budget | null)`: saves; may throw (the sheet stays open and shows the error).
 * - `text`: replaces the usual explanation (e.g. Home's note about leaving income mode).
 * - `linkLabel` + `onLink()`: optional quiet link at the bottom (Home: Clear all).
 */
export default function BudgetSheet({ visible, budget, currency, text, linkLabel, onLink, onSave, onClose }) {
  const { t } = useT()
  const code = budget?.currency ?? currency
  return (
    <AmountSheet
      visible={visible}
      title={t('budget.title')}
      text={text ?? t('budget.text')}
      suffix={t('budget.perMonth')}
      currency={code}
      initialAmount={budget?.amount ?? null}
      saveLabel={t('budget.save')}
      onSave={(amount) => onSave({ amount, currency: code })}
      removeLabel={t('budget.remove')}
      onRemove={budget ? () => onSave(null) : undefined}
      linkLabel={linkLabel}
      onLink={onLink}
      onClose={onClose}
    />
  )
}
