// Lets `node --test` import the app's TypeScript modules, which import each
// other without the ".ts" extension (Vite's way). Node strips the types itself.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (e) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) return next(`${specifier}.ts`, context);
    throw e;
  }
}
