import { useId, type ReactNode } from "react";
import { formatMoney, today } from "../format";
import type { Account, Category, CategoryKind, Instrument, InstrumentKind } from "../types";

type FieldProps = {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
};

export type Choice<T extends string = string> = { value: T; label: string };

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function TextField({ label, hint, value, onChange, required }: FieldProps) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="text"
        autoComplete="off"
        maxLength={500}
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function NumberField({
  label,
  hint,
  value,
  onChange,
  required = true,
  placeholder,
}: FieldProps & { placeholder?: string }) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="number"
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function DateField({
  label,
  hint,
  value,
  onChange,
  required = true,
  future = false,
}: FieldProps & { future?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="date"
        value={value}
        required={required}
        max={future ? "9999-12-31" : today()}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function SelectField<T extends string>({
  label,
  hint,
  value,
  choices,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T | "";
  choices: Choice<T>[];
  placeholder?: string;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <select value={value} required onChange={(event) => onChange(event.target.value as T)}>
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Segments<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="segments">
      <legend className="visually-hidden">{label}</legend>
      {choices.map((choice) => (
        <label key={choice.value}>
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
          />
          <span>{choice.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export const noAccount = "none";

export function AccountField({
  label = "Account",
  hint,
  value,
  accounts,
  allowNone,
  onChange,
}: {
  label?: string;
  hint?: string;
  value: string;
  accounts: Account[];
  allowNone?: string;
  onChange: (value: string) => void;
}) {
  const choices: Choice[] = accounts
    .filter((account) => !account.archived || String(account.id) === value)
    .map((account) => ({
      value: String(account.id),
      label: `${account.name} (${formatMoney(account.balance)})`,
    }));
  if (allowNone) {
    choices.push({ value: noAccount, label: allowNone });
  }
  return (
    <SelectField
      label={label}
      hint={hint}
      value={value}
      choices={choices}
      placeholder="Choose an account"
      onChange={onChange}
    />
  );
}

export function accountIdOf(value: string): number | null {
  return value === noAccount ? null : Number(value);
}

export function CategoryField({
  value,
  kind,
  categories,
  onChange,
}: {
  value: string;
  kind: CategoryKind;
  categories: Category[];
  onChange: (value: string) => void;
}) {
  const choices = categories
    .filter((category) => category.kind === kind)
    .filter((category) => !category.archived || String(category.id) === value)
    .map((category) => ({ value: String(category.id), label: category.name }));
  return (
    <SelectField
      label="Category"
      value={value}
      choices={choices}
      placeholder="Choose a category"
      onChange={onChange}
    />
  );
}

export function InstrumentField({
  label,
  hint,
  value,
  kind,
  instruments,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  kind: InstrumentKind;
  instruments: Instrument[];
  onChange: (value: string) => void;
}) {
  const list = useId();
  return (
    <Field label={label} hint={hint}>
      <input
        type="text"
        list={list}
        autoComplete="off"
        maxLength={100}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={list}>
        {instruments
          .filter((instrument) => instrument.kind === kind)
          .map((instrument) => (
            <option key={instrument.id} value={instrument.name} />
          ))}
      </datalist>
    </Field>
  );
}
