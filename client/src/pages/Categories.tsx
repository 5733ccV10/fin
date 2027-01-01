import { useState } from "react";
import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import { Empty, Loaded, PageHeader, Section, Tag } from "../components/Display";
import { TextField } from "../components/Fields";
import { useApi, useForm } from "../hooks";
import type { Category, CategoryKind } from "../types";

type Editing = { kind: CategoryKind; category?: Category };

const groups: { kind: CategoryKind; title: string }[] = [
  { kind: "expense", title: "Spending" },
  { kind: "income", title: "Income" },
];

function CategoryDialog({ kind, category, onClose }: Editing & { onClose: () => void }) {
  const { values, set } = useForm({
    name: category?.name ?? "",
    archived: category?.archived ?? false,
  });
  const fixed = category?.code != null;

  const save = async () => {
    const body = { ...values, kind };
    await (category ? api.put(`/categories/${category.id}`, body) : api.post("/categories", body));
  };

  return (
    <FormDialog
      title={category ? "Edit category" : `Add ${kind === "expense" ? "spending" : "income"} category`}
      onClose={onClose}
      onSubmit={save}
      onDelete={
        category && !fixed ? () => api.remove(`/categories/${category.id}`) : undefined
      }
      deleteQuestion="Delete this category? This only works if no transaction uses it."
    >
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      {category && !fixed && (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={values.archived}
            onChange={(event) => set("archived", event.target.checked)}
          />
          Archived (hidden when adding transactions)
        </label>
      )}
    </FormDialog>
  );
}

export function CategoriesPage() {
  const categories = useApi<Category[]>("/categories");
  const [editing, setEditing] = useState<Editing>();

  return (
    <>
      <PageHeader title="Categories" />
      <Loaded from={categories}>
        {(data) => (
          <div className="columns">
            {groups.map(({ kind, title }) => {
              const group = data.filter((category) => category.kind === kind);
              return (
                <Section
                  key={kind}
                  title={title}
                  action={
                    <button type="button" className="link" onClick={() => setEditing({ kind })}>
                      Add
                    </button>
                  }
                >
                  {group.length === 0 && <Empty>No categories yet.</Empty>}
                  <ul className="list">
                    {group.map((category) => (
                      <li key={category.id}>
                        <span>
                          {category.name} {category.archived && <Tag>Archived</Tag>}
                        </span>
                        <button
                          type="button"
                          className="link"
                          aria-label={`Edit ${category.name}`}
                          onClick={() => setEditing({ kind, category })}
                        >
                          Edit
                        </button>
                      </li>
                    ))}
                  </ul>
                </Section>
              );
            })}
          </div>
        )}
      </Loaded>
      {editing && <CategoryDialog {...editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}
