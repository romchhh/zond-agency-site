import { revalidatePath } from "next/cache";
import { setContentVisible, type VisibilityKind } from "@/cms/visibility";
import { adminJson, requireAdminSession } from "@/lib/admin/http";

const KINDS = new Set<VisibilityKind>(["cases", "services", "blog", "pages"]);

function bustPublicCache() {
  try {
    revalidatePath("/", "layout");
    revalidatePath("/uk", "layout");
    revalidatePath("/en", "layout");
    revalidatePath("/ru", "layout");
  } catch (error) {
    console.error("visibility: revalidate failed", error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  let body: { kind?: string; slug?: string; visible?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return adminJson({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const kind = body.kind as VisibilityKind;
  const slug = body.slug?.trim();
  if (!KINDS.has(kind) || !slug || typeof body.visible !== "boolean") {
    return adminJson({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const visibility = await setContentVisible(kind, slug, body.visible);
  bustPublicCache();
  return adminJson({ ok: true, visibility });
}
