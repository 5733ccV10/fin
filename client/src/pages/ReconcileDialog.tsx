import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import { NumberField } from "../components/Fields";
import { formatMoney, parseMoney } from "../format";
import { useForm } from "../hooks";

export function ReconcileDialog({
  name,
  balance,
  path,
  onClose,
}: {
  name: string;
  balance: number;
  path: string;
  onClose: () => void;
}) {
  const { values, set } = useForm({ balance: "" });

  return (
    <FormDialog
      title={`Reconcile ${name}`}
      done={`${name} reconciled.`}
      onClose={onClose}
      onSubmit={() =>
        api.post(`${path}/reconcile`, { balance: parseMoney(values.balance, "The amount") })
      }
    >
      <p className="hint">
        Fin says the balance is <strong>{formatMoney(balance)}</strong>. Any difference is recorded
        today as an adjustment.
      </p>
      <NumberField
        label="Real balance (₹)"
        value={values.balance}
        onChange={(real) => set("balance", real)}
      />
    </FormDialog>
  );
}
