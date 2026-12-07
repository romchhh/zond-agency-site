import { restoreCasesFromCode } from "../src/cms/restore-cases";

async function main() {
  const result = await restoreCasesFromCode();
  console.log(JSON.stringify({
    published: result.published,
    catalogs: result.catalogs,
    bodies: result.bodies.length,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
