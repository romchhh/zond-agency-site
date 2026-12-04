import { seedCmsFromCode } from "../src/cms/seed";

async function main() {
  const force = process.argv.includes("--force");
  const result = await seedCmsFromCode({ mode: force ? "force" : "fill-missing" });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
