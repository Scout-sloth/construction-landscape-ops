import {
  ENV_LABELS,
  type AppEnvironment,
} from "@/lib/environment";
import { switchEnvironment } from "@/actions/environment";

export function EnvironmentSwitch({
  environment,
}: {
  environment: AppEnvironment;
}) {
  const isSandbox = environment === "sandbox";

  return (
    <div
      className="env-switch"
      style={{
        padding: "0.85rem",
        borderRadius: 14,
        background: isSandbox
          ? "rgba(196, 123, 45, 0.16)"
          : "rgba(255,255,255,0.06)",
        border: isSandbox
          ? "1px solid rgba(196, 123, 45, 0.35)"
          : "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <div
        className="row space-between"
        style={{ gap: "0.5rem", alignItems: "center" }}
      >
        <div>
          <p
            style={{
              margin: 0,
              fontSize: "0.72rem",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "rgba(238,243,240,0.55)",
              fontWeight: 600,
            }}
          >
            Data environment
          </p>
          <p style={{ margin: "0.35rem 0 0", fontWeight: 650 }}>
            <span className={isSandbox ? "badge badge-warn" : "badge badge-live"}>
              {ENV_LABELS[environment]}
            </span>
          </p>
        </div>
      </div>
      <p
        style={{
          margin: "0.65rem 0 0.75rem",
          color: "rgba(238,243,240,0.62)",
          fontSize: "0.82rem",
          lineHeight: 1.4,
        }}
      >
        {isSandbox
          ? "Test data only — not mixed with live clients or jobs."
          : "Production workspace data."}
      </p>
      <div className="row" style={{ gap: "0.4rem" }}>
        <form action={switchEnvironment}>
          <input type="hidden" name="environment" value="live" />
          <button
            type="submit"
            className="btn env-btn"
            disabled={environment === "live"}
            style={
              environment === "live"
                ? {
                    opacity: 1,
                    background: "rgba(255,255,255,0.18)",
                    cursor: "default",
                  }
                : {
                    background: "transparent",
                    border: "1px solid rgba(255,255,255,0.22)",
                  }
            }
          >
            Live
          </button>
        </form>
        <form action={switchEnvironment}>
          <input type="hidden" name="environment" value="sandbox" />
          <button
            type="submit"
            className="btn env-btn"
            disabled={environment === "sandbox"}
            style={
              environment === "sandbox"
                ? {
                    opacity: 1,
                    background: "rgba(196, 123, 45, 0.85)",
                    cursor: "default",
                  }
                : {
                    background: "transparent",
                    border: "1px solid rgba(255,255,255,0.22)",
                  }
            }
          >
            Sandbox
          </button>
        </form>
      </div>
    </div>
  );
}
