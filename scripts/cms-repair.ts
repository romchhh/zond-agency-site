import { repairCmsStore } from "../src/cms/repair";

async function main() {
  const result = await repairCmsStore();
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
