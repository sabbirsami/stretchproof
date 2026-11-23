// Build the browser detector bundle once before any test runs.
export default async function setup() {
  // @ts-ignore - plain ESM build script
  const { buildDetector } = await import('../../scripts/build.mjs');
  await buildDetector();
}
