import {
  replaceMediaSrc,
  replaceGallerySrcAt,
  applyBodyDocMediaEdits,
  applyCaseMediaEdits,
  mediaMatchKey,
  syncGallerySrcsFromMedia,
  gallerySrcsMatchMedia,
  stripBannerFromMediaList,
  stripBannerFromGalleryBlocks,
  sanitizeCaseBodyBanners,
} from "../src/lib/admin/media-captions";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function flatSrcs(blocks: Array<{ images: Array<{ src: string }> }>): string[] {
  return blocks.flatMap((b) => b.images.map((i) => i.src));
}

const media = Array.from(
  { length: 17 },
  (_, i) => `media/home-hub/${String(i + 1).padStart(2, "0")}.jpg`,
);

function galleryBlocks(paths: string[]) {
  return [
    {
      type: "gallery",
      images: paths
        .slice(0, 5)
        .map((src) => ({ src: `/assets/cases/${src.replace(/^media\//, "")}` })),
    },
    {
      type: "gallery",
      images: paths
        .slice(5)
        .map((src) => ({ src: `/assets/cases/${src.replace(/^media\//, "")}` })),
    },
  ];
}

const blocks = galleryBlocks(media);
const body = "[IMG: media/home-hub/02.jpg]\n\n[IMG: media/home-hub/03.jpg]";

// 1) Exact path — one sibling only.
{
  const one = replaceMediaSrc(blocks, "media/home-hub/01.jpg", "/uploads/cms/NEW.jpg") as typeof blocks;
  const flat = flatSrcs(one);
  assert(flat.filter((s) => s.includes("NEW")).length === 1, "only one NEW");
  assert(flat[1]?.includes("02.jpg"), "02 intact");
}

// 2) Index-scoped even with duplicate paths (post-corruption recovery edit).
{
  const corrupted = galleryBlocks(Array.from({ length: 17 }, () => "media/home-hub/17.jpg"));
  const fixed = replaceGallerySrcAt(
    corrupted,
    4,
    "media/home-hub/17.jpg",
    "/uploads/cms/ONLY5.jpg",
  ) as typeof corrupted;
  const flat = flatSrcs(fixed);
  assert(flat.filter((s) => s.includes("ONLY5")).length === 1, "index one slot");
  assert(flat[4]?.includes("ONLY5"), "slot 4");
  assert(flat[0]?.includes("17.jpg"), "slot 0 intact");
}

// 3) applyBodyDocMediaEdits single media slot across locales.
// Cover is distinct from gallery media so strip-banner does not shift indices.
{
  const prev = {
    shared: { media, cover: "/assets/cases/home-hub/cover.mp4" },
    uk: { blocks, body },
    en: { blocks, body },
    ru: { blocks, body },
  };
  const nextMedia = [...media];
  nextMedia[4] = "/uploads/cms/ONLY5.jpg";
  const out = applyBodyDocMediaEdits(prev, {
    shared: { media: nextMedia, cover: prev.shared.cover },
    uk: { blocks, body },
    en: { blocks, body },
    ru: { blocks, body },
  }) as typeof prev;
  for (const loc of ["uk", "en", "ru"] as const) {
    const list = flatSrcs(out[loc].blocks as typeof blocks);
    assert(list.filter((s) => s.includes("ONLY5")).length === 1, `${loc} one`);
    assert(list[4]?.includes("ONLY5"), `${loc} slot`);
  }
}

// 4) Cover change must not rewrite gallery slots that share the same path.
{
  const prev = {
    media: ["media/home-hub/01.jpg", "media/home-hub/02.jpg"],
    cover: "/assets/cases/home-hub/01.jpg",
    blocks: [
      {
        type: "gallery",
        images: [
          { src: "/assets/cases/home-hub/01.jpg" },
          { src: "/assets/cases/home-hub/02.jpg" },
        ],
      },
    ],
    body: "[IMG: /assets/cases/home-hub/01.jpg]",
  };
  const next = applyCaseMediaEdits(prev, {
    ...prev,
    cover: "/uploads/cms/COVER.jpg",
  });
  const list = (next.blocks as typeof prev.blocks)[0]!.images.map((i) => i.src);
  assert(list[0]?.includes("01.jpg"), "cover change leaves gallery 01");
  assert(list[1]?.includes("02.jpg"), "gallery 02 intact");
  assert(String(next.body).includes("/uploads/cms/COVER.jpg"), "body cover tag updated");
}

// 5) Old 1.jpg must not clobber 10/11 via substring.
{
  const hazard = replaceMediaSrc(
    galleryBlocks(["media/home-hub/1.jpg", "media/home-hub/10.jpg", "media/home-hub/11.jpg"]),
    "media/home-hub/1.jpg",
    "/uploads/cms/ONE.jpg",
  ) as typeof blocks;
  const flat = flatSrcs(hazard);
  assert(flat[0]?.includes("ONE"), "1 replaced");
  assert(flat[1]?.includes("10.jpg"), "10 safe");
  assert(flat[2]?.includes("11.jpg"), "11 safe");
}

// 6) Double-save idempotency: editor already rewrote blocks, API rewrite must no-op extras.
{
  const prev = {
    shared: { media: [...media] },
    uk: { blocks: galleryBlocks(media) },
  };
  const nextMedia = [...media];
  nextMedia[2] = "/uploads/cms/SLOT3.jpg";
  const already = galleryBlocks(nextMedia);
  const out = applyBodyDocMediaEdits(prev, {
    shared: { media: nextMedia },
    uk: { blocks: already },
  }) as typeof prev;
  const list = flatSrcs(out.uk.blocks as typeof blocks);
  assert(list.filter((s) => s.includes("SLOT3")).length === 1, "idempotent one");
  assert(list[2]?.includes("SLOT3"), "idempotent slot");
  assert(list[0]?.includes("01.jpg"), "idempotent first");
}

// 7) Reorder media list should rewrite gallery slots by index correctly.
{
  const prevMedia = ["a.jpg", "b.jpg", "c.jpg"];
  const prevBlocks = [
    {
      type: "gallery",
      images: [{ src: "a.jpg" }, { src: "b.jpg" }, { src: "c.jpg" }],
    },
  ];
  const nextMedia = ["c.jpg", "b.jpg", "a.jpg"];
  const out = applyCaseMediaEdits(
    { media: prevMedia, blocks: prevBlocks },
    { media: nextMedia, blocks: prevBlocks },
  );
  const list = (out.blocks as typeof prevBlocks)[0]!.images.map((i) => i.src);
  assert(list.join(",") === "c.jpg,b.jpg,a.jpg", `reorder got ${list.join(",")}`);
}

// 8) Folder-like from must not rewrite.
{
  const prefixed = replaceMediaSrc(blocks, "media/home-hub", "/uploads/cms/BAD.jpg") as typeof blocks;
  assert(
    flatSrcs(prefixed).every((s) => s.includes("home-hub")),
    "folder-like from ignored",
  );
}

// 9) Full media→gallery sync is gone: unchanged media must not rewrite blocks.
{
  const goodMedia = ["media/a.jpg", "media/b.jpg", "media/c.jpg"];
  const badBlocks = [
    {
      type: "gallery",
      images: [
        { src: "/uploads/cms/SAME.jpg", caption: "keep" },
        { src: "/uploads/cms/SAME.jpg" },
        { src: "/uploads/cms/SAME.jpg" },
      ],
    },
  ];
  const prev = {
    shared: { media: goodMedia },
    uk: { blocks: badBlocks },
  };
  const out = applyBodyDocMediaEdits(prev, prev) as typeof prev;
  const list = flatSrcs(out.uk.blocks as typeof badBlocks);
  assert(list.every((s) => s.includes("SAME")), "no full sync rewrite");
  assert(
    (out.uk.blocks as typeof badBlocks)[0]!.images[0]!.caption === "keep",
    "caption kept",
  );
}

// 10) syncGallerySrcsFromMedia direct
{
  const bad = [
    { type: "gallery", images: [{ src: "x.jpg" }, { src: "y.jpg" }] },
  ];
  const synced = syncGallerySrcsFromMedia(bad, ["media/1.jpg", "media/2.jpg"]) as typeof bad;
  assert(synced[0]!.images[0]!.src.includes("1.jpg"), "direct sync");
}

// 11) cover/listCover must be stripped from media + gallery blocks.
{
  const mediaList = ["media/home-hub/01.jpg", "media/home-hub/02.jpg"];
  const cleaned = stripBannerFromMediaList(
    mediaList,
    "/assets/cases/home-hub/01.jpg",
    "/assets/cases/home-hub/cover.mp4",
  );
  assert(cleaned.length === 1 && cleaned[0]?.includes("02"), "banner stripped from media");
  const blocks = [
    {
      type: "gallery",
      images: [
        { src: "/assets/cases/home-hub/01.jpg" },
        { src: "/assets/cases/home-hub/02.jpg" },
      ],
    },
  ];
  const stripped = stripBannerFromGalleryBlocks(
    blocks,
    "/assets/cases/home-hub/01.jpg",
    null,
  ) as typeof blocks;
  assert(stripped[0]!.images.length === 1, "cover removed from gallery");
  assert(stripped[0]!.images[0]!.src.includes("02"), "02 remains");
}

// 12) listCover (card) must not survive as media[0] / gallery[0].
{
  const mediaList = [
    "/assets/cases/home-hub/cover.mp4",
    "media/home-hub/02.jpg",
    "media/home-hub/03.jpg",
  ];
  const cleaned = stripBannerFromMediaList(
    mediaList,
    "/assets/cases/home-hub/01.jpg",
    "assets/cases/home-hub/cover.mp4", // missing leading slash variant
  );
  assert(cleaned.length === 2, "listCover stripped");
  assert(!cleaned.some((s) => s.includes("cover.mp4")), "no cover.mp4 in media");
  const prev = {
    shared: {
      media: mediaList,
      cover: "/assets/cases/home-hub/01.jpg",
      listCover: "/assets/cases/home-hub/cover.mp4",
    },
    uk: {
      blocks: [
        {
          type: "gallery",
          images: [
            { src: "/assets/cases/home-hub/cover.mp4" },
            { src: "/assets/cases/home-hub/02.jpg" },
          ],
        },
      ],
    },
  };
  const out = sanitizeCaseBodyBanners(applyBodyDocMediaEdits(prev, prev)) as typeof prev;
  const sharedMedia = (out.shared as { media: string[] }).media;
  assert(!sharedMedia.some((s) => s.includes("cover.mp4")), "saved media clean");
  const list = flatSrcs(out.uk.blocks as typeof blocks);
  assert(!list.some((s) => s.includes("cover.mp4")), "saved gallery clean");
  assert(list[0]?.includes("02.jpg"), "gallery starts at 02");
}

// 13) Saving must NOT inject listCover as gallery[0] via media sync.
{
  const prev = {
    shared: {
      media: ["media/x/01.jpg", "media/x/02.jpg"],
      cover: "/assets/cases/x/banner.jpg",
      listCover: "/assets/cases/x/cover.mp4",
    },
    uk: {
      blocks: [
        {
          type: "gallery",
          images: [
            { src: "/assets/cases/x/01.jpg" },
            { src: "/assets/cases/x/02.jpg" },
          ],
        },
      ],
    },
  };
  // Dirty client payload: listCover wrongly prepended to media (the production bug).
  const dirty = {
    ...prev,
    shared: {
      ...prev.shared,
      media: ["/assets/cases/x/cover.mp4", "media/x/01.jpg", "media/x/02.jpg"],
    },
  };
  const out = sanitizeCaseBodyBanners(applyBodyDocMediaEdits(prev, dirty)) as typeof prev;
  const sharedMedia = (out.shared as { media: string[] }).media;
  assert(sharedMedia[0]?.includes("01.jpg"), `media0 is gallery not card: ${sharedMedia[0]}`);
  assert(!sharedMedia.some((s) => s.includes("cover.mp4")), "no card in media");
  const list = flatSrcs(out.uk.blocks as typeof blocks);
  assert(!list.some((s) => s.includes("cover.mp4")), "no card in gallery blocks");
  assert(list[0]?.includes("01.jpg"), "gallery still starts at 01");
}

// 14) Cover broadcast into every slot must not sanitize into an empty gallery.
{
  const cover = "/uploads/cms/BANNER.jpg";
  const prev = {
    shared: {
      media: Array.from({ length: 8 }, () => cover),
      cover,
      listCover: "/assets/cases/x/cover.mp4",
    },
    uk: {
      blocks: [
        {
          type: "gallery",
          images: Array.from({ length: 8 }, () => ({ src: cover })),
        },
      ],
    },
  };
  const out = sanitizeCaseBodyBanners(prev) as typeof prev;
  const list = flatSrcs(out.uk.blocks as typeof blocks);
  assert(list.length >= 1, "gallery not wiped blank after banner-strip");
}

console.log("ok", mediaMatchKey("media/home-hub/01.jpg"));
