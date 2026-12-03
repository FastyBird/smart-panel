# @fastybird/example-extension

This is a minimal example of a **Smart Panel extension**.

### 🧩 Manifest

```json
{
  "name": "@fastybird/smart-panel-extension-example",
  "main": "dist/index.js",
  "fastybird": {
    "smartPanelBackend": {
      "kind": "plugin",
      "routePrefix": "example-extension",
      "extensionExport": "ExampleExtensionModule",
      "sdkVersion": "^1.0.0",
      "displayName": "Example Extension",
      "description": "Shows how to build a minimal extension for Smart Panel.",
      "numericOperatorsExport": "exampleNumericOperators",
      "configOwnerType": "example-extension"
    },
    "smartPanelAdmin": {
      "kind": "plugin",
      "extensionEntry": "admin/index.js",
      "displayName": "Example Admin",
      "description": "Settings form for the example extension, built on the admin plugin slot contract"
    }
  }
}
```

The backend entry also exports a typed `temperature_offset` numeric operator, the registered config model and update
DTO. Both manifest opt-in fields identify the real `example-extension` owner. The module registers its config mapper
and package-owned extension metadata explicitly; discovery does not do this for it. The fixture defaults disabled.
See [trusted numeric operators](../../docs/trusted-numeric-operators.md). This is trusted synchronous Node code,
with no sandbox, CPU timeout or protective-device authority.

### Automation cards

`src/automation-cards.ts` adds one trigger (`example-extension.signal.received`), one condition
(`example-extension.signal.recent`) and one action (`example-extension.signal.send`) to automations. They are typed
against `@fastybird/smart-panel-extension-sdk` only; the module imports `AutomationsModule` and registers them with
`AutomationNodeTypeRegistryService` in `onModuleInit`. They are offered and run only while the plugin is enabled, and
the admin edits them with the generic form built from their `configSchema`. See
[Adding automation cards](../../docs/extensions.md#adding-automation-cards).

```bash
pnpm --filter @fastybird/smart-panel-extension-sdk build
cd packages/example-extension && npm test
```

The tests run the TypeScript sources directly, which needs Node.js 22.18+ on the 22 line or 23.6+ (the monorepo uses 24); the test
script stops with a message on an older one. The `engines` range of the package is about its built output, which
the backend loads.

### Admin settings form

`assets/` is the admin side: one settings form in the `pluginConfigEditForm` slot, following the admin plugin slot
contract ([`docs/extensions.md`](../../docs/extensions.md#admin-plugin-slots), and section 7 of
[`docs/admin-ui-design-spec.md`](../../docs/admin-ui-design-spec.md)).

- `example-config-form.vue` draws one `<plugin-form-section>` with the endpoint, the API token in a `<secret-input>`
  and a `<test-connection>` that posts what the form shows to the extension's own `test-connection` route
  (`src/example.controller.ts`). That route requests the endpoint from the server; it sends the stored token only to
  the stored endpoint, so testing another address needs the token typed again. It refuses loopback, link-local,
  multicast and broadcast destinations, checked on every address DNS returns, does not follow redirects, and sends
  the token only over HTTPS. The admin registers those components
  globally; their props and the form's props and events are typed in the SDK (`Admin*` types). The host draws the
  identity row and the Save footer; the form saves the config itself when Save sets `remoteFormSubmit`.
- `index.ts` registers the form with the admin's plugins manager, with a Zod `pluginConfigSchema`: the admin keeps
  only the config fields that schema names.
- The API token is a write-only secret (`secretFields` in `src/index.ts`, see
  [`docs/config-secrets.md`](../../docs/config-secrets.md)): the config API returns only `api_token_configured`.
- `vite.config.ts` builds `admin/index.js` with `vue`, `vue-i18n`, `element-plus` and `zod` external, so the form
  shares the admin's copies, whether the extension is built into the admin or the admin loads `admin/index.js` at
  runtime.
- `eslint.config.mjs` lints the form with the admin design system rules from
  `@fastybird/smart-panel-extension-sdk/eslint` (`npm run lint:admin`).
