import { useTranslation } from "react-i18next"
import { Field } from "@/components/field"
import { Input } from "@/components/ui/input"
import { OptionSelect } from "@/components/option-select"
import { callingCodes } from "@/lib/calling-codes"

export type Telephone = { region: string; digits: string }

/** A country calling code and the number after it, side by side. */
export function TelephoneFields({
  value,
  onChange,
  required,
  label,
}: {
  value: Telephone
  onChange: (value: Telephone) => void
  required?: boolean
  label?: string
}) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)] gap-3">
      <Field label={t("patients.phone.country")}>
        <OptionSelect
          value={value.region}
          onChange={(region) => onChange({ ...value, region })}
          options={callingCodes.map(({ region, code, name }) => ({
            value: region,
            label: `${name} (${code})`,
          }))}
        />
      </Field>
      <Field label={label ?? t("patients.phone.number")} required={required}>
        <Input
          type="tel"
          inputMode="numeric"
          pattern="[0-9]+"
          maxLength={14}
          required={required}
          value={value.digits}
          onChange={(event) =>
            onChange({ ...value, digits: event.target.value })
          }
        />
      </Field>
    </div>
  )
}
