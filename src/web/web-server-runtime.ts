export type WebServerMode = "debug" | "production";

/** Resolved when the web server starts; shared by HTTP layer and API handlers. */
export type WebServerRuntime = Readonly<{
  mode: WebServerMode;
  /** Log each /api request to stderr. */
  apiRequestLogging: boolean;
  /** Omit cache headers on static assets. */
  staticNoCache: boolean;
  /** Return detailed error messages in JSON 500 responses. */
  exposeErrorDetails: boolean;
  /** Honor `x-role` for RBAC impersonation (debug only). */
  allowDebugRoleHeader: boolean;
}>;

export type StartWebServerFlags = {
  debug?: boolean;
};

export function resolveWebServerRuntime(flags: StartWebServerFlags = {}): WebServerRuntime {
  if (flags.debug === true) {
    return {
      mode: "debug",
      apiRequestLogging: true,
      staticNoCache: true,
      exposeErrorDetails: true,
      allowDebugRoleHeader: true,
    };
  }
  return {
    mode: "production",
    apiRequestLogging: false,
    staticNoCache: false,
    exposeErrorDetails: false,
    allowDebugRoleHeader: false,
  };
}

export function publicRuntimePayload(runtime: WebServerRuntime): {
  mode: WebServerMode;
  debugRoleSwitch: boolean;
} {
  return { mode: runtime.mode, debugRoleSwitch: runtime.allowDebugRoleHeader };
}