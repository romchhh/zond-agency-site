import { AdminContentList } from "@/components/admin/AdminContentList";
import { getCmsRegistry } from "@/cms/registry";
import { listCmsDocIds } from "@/cms/store";
import { readVisibilitySync } from "@/cms/visibility";

export const dynamic = "force-dynamic";

export default async function AdminContentPage() {
  const registry = getCmsRegistry();
  const existing = new Set(await listCmsDocIds());
  const docs = registry.map((doc) => ({
    ...doc,
    seeded: existing.has(doc.id),
  }));

  return (
    <>
      <h1 className="admin-page-title">Контент</h1>
      <p className="admin-page-lead">
        Відкрийте сторінку → мова зверху → блоки як на сайті. Медіа спільні для всіх мов, тексти —
        окремо. Збережіть і оновіть сайт.
      </p>
      <AdminContentList docs={docs} hidden={readVisibilitySync()} />
    </>
  );
}
