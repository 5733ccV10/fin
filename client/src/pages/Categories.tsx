import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Tag } from "../components/Display";
import { ArchivedField, TextField } from "../components/Fields";
import { List, type Column, type RowAction } from "../components/List";
import { navigate, useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Category, CategoryKind } from "../types";

const groups: { kind: CategoryKind; title: string }[] = [
  { kind: "expense", title: "Spending" },
  { kind: "income", title: "Income" },
];

function CategoryDialog({
  kind,
  category,
  onClose,
}: {
  kind: CategoryKind;
  category?: Category;
  onClose: () => void;
}) {
  const { values, set } = useForm({
    name: category?.name ?? "",
    archived: category?.archived ?? false,
  });

  const save = async () => {
    const body = { ...values, kind };
    await (category ? api.put(`/categories/${category.id}`, body) : api.post("/categories", body));
  };

  return (
    <FormDialog
      title={category ? "Edit category" : `Add ${kind === "expense" ? "spending" : "income"} category`}
      onClose={onClose}
      onSubmit={save}
    >
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      {category && category.code === null && (
        <ArchivedField
          value={values.archived}
          onChange={(archived) => set("archived", archived)}
        />
      )}
    </FormDialog>
  );
}

const columns: Column<Category>[] = [
  {
    label: "Category",
    cell: (category) => (
      <>
        {category.name} {category.archived && <Tag>Archived</Tag>}
      </>
    ),
  },
];

const actions: RowAction<Category>[] = [
  {
    key: "Enter",
    label: "Transactions",
    run: (category) => navigate(`transactions?categoryId=${category.id}`),
  },
  {
    key: "e",
    label: "Edit",
    run: (category) =>
      showDialog((close) => (
        <CategoryDialog kind={category.kind} category={category} onClose={close} />
      )),
  },
  {
    key: "Delete",
    label: "Delete",
    when: (category) => category.code === null,
    run: (category) =>
      confirmDelete(
        "Delete category",
        `Delete ${category.name}? This only works if no transaction uses it.`,
        `/categories/${category.id}`,
      ),
  },
];

function addCategory(kind: CategoryKind) {
  showDialog((close) => <CategoryDialog kind={kind} onClose={close} />);
}

export function CategoriesPage() {
  const categories = useApi<Category[]>("/categories");
  useCommands("page", [
    { key: "a", label: "Add spending", run: () => addCategory("expense") },
    { key: "i", label: "Add income", run: () => addCategory("income") },
  ]);

  return (
    <Loaded from={categories}>
      {(data) => (
        <div className="halves">
          {groups.map(({ kind, title }) => (
            <List
              key={kind}
              title={title}
              columns={columns}
              rows={data.filter((category) => category.kind === kind)}
              rowKey={(category) => category.id}
              actions={actions}
              empty="No categories yet."
            />
          ))}
        </div>
      )}
    </Loaded>
  );
}
