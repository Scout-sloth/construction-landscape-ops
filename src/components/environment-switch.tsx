import {
  environmentForRole,
  type UserRole,
} from "@/lib/auth";
import {
  ENV_LABELS,
  type AppEnvironment,
} from "@/lib/environment";

export function EnvironmentSwitch({
  environment,
  role,
}: {
  environment: AppEnvironment;
  role: UserRole;
}) {
  const isSandbox = environment === "sandbox";
  const allowed = environmentForRole(role);
  const roleLabel = role === "owner" ? "Owner" : "Dev";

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
          margin: "0.65rem 0 0",
          color: "rgba(238,243,240,0.62)",
          fontSize: "0.82rem",
          lineHeight: 1.4,
        }}
      >
        {roleLabel} accounts are locked to {ENV_LABELS[allowed]} data.
        Switching is disabled for this role.
      </p>
    </div>
  );
}
