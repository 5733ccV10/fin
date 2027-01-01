import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { dateToText, formatMoney, readDate, shiftDate, today } from "../format";
import type { Account, Category, CategoryKind } from "../types";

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
      {hint && <small>{hint}</small>}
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
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

const dateSteps: Record<string, number | undefined> = { "+": 1, "=": 1, "-": -1 };

function dateProblem(text: string, value: string, future: boolean): string {
  if (text.trim() === "") return "";
  if (value === "") return "type it like 31/12/2026, or just the day.";
  return !future && value > today() ? "it can't be in the future." : "";
}

export function DateField({
  label,
  hint = "+ and − change the day, T is today",
  value,
  onChange,
  required = true,
  future = false,
}: FieldProps & { future?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(dateToText(value));
  const problem = dateProblem(text, value, future);

  useEffect(() => {
    input.current?.setCustomValidity(problem);
  }, [problem]);

  const pick = (date: string) => {
    setText(dateToText(date));
    onChange(date);
  };

  return (
    <Field label={label} hint={hint}>
      <input
        ref={input}
        type="text"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        value={text}
        required={required}
        onChange={(event) => {
          setText(event.target.value);
          onChange(readDate(event.target.value));
        }}
        onBlur={() => {
          if (value) setText(dateToText(value));
        }}
        onKeyDown={(event) => {
          if (event.ctrlKey || event.altKey || event.metaKey) return;
          const step = dateSteps[event.key];
          if (step !== undefined) {
            event.preventDefault();
            pick(value ? shiftDate(value, step) : today());
          } else if (event.key.toLowerCase() === "t") {
            event.preventDefault();
            pick(today());
          }
        }}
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
      <select
        value={value}
        required={placeholder !== undefined}
        onChange={(event) => onChange(event.target.value as T)}
      >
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

export function SuggestField({
  label,
  hint,
  value,
  suggestions,
  onChange,
}: FieldProps & { suggestions: string[] }) {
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
        {suggestions.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>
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
    <fieldset className="field">
      <legend className="field-label">{label}</legend>
      <div className="segments">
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
      </div>
    </fieldset>
  );
}

export function ArchivedField({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Field label="Archived" hint="Hidden when adding transactions. Space switches it.">
      <input
        type="checkbox"
        checked={value}
        onChange={(event) => onChange(event.target.checked)}
      />
    </Field>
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
