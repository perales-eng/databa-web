import { describe, it, expect } from "vitest";
import { invitationEmail } from "@/lib/email";

describe("invitationEmail", () => {
  it("genera subject con nombres del inviter y org", () => {
    const { subject } = invitationEmail({
      organizationName: "Clínica X",
      inviterName: "Ana",
      inviteUrl: "https://app/invite/abc",
      role: "THERAPIST",
    });
    expect(subject).toBe("Ana te invitó a Clínica X en datABA");
  });

  it("incluye el link en HTML y text", () => {
    const url = "https://app/invite/token-123";
    const { html, text } = invitationEmail({
      organizationName: "Org",
      inviterName: "Inv",
      inviteUrl: url,
      role: "ADMIN",
    });
    expect(html).toContain(url);
    expect(text).toContain(url);
    expect(html).toContain("Administrador");
  });

  it("escapa HTML peligroso en nombres", () => {
    const { html } = invitationEmail({
      organizationName: "<script>alert(1)</script>",
      inviterName: 'Bob "the" <evil>',
      inviteUrl: "https://app/invite/x",
      role: "THERAPIST",
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&quot;the&quot;");
  });

  it("cuando invita la organización (inviterName === org) no repite el nombre", () => {
    const { subject, html, text } = invitationEmail({
      organizationName: "Mi consu",
      inviterName: "Mi consu", // sin nombre personal → se usa el de la org
      inviteUrl: "https://app/invite/x",
      role: "THERAPIST",
    });
    expect(subject).toBe("Mi consu te invitó a datABA");
    expect(html).toContain("te invitó a unirte a su equipo en datABA");
    expect(text).toContain("Mi consu te invitó a unirte a su equipo en datABA como Terapeuta");
    // no debe repetir el nombre de la org dos veces seguidas
    expect(subject).not.toContain("Mi consu te invitó a Mi consu");
  });

  it("traduce el rol al castellano", () => {
    expect(invitationEmail({ organizationName: "o", inviterName: "i", inviteUrl: "u", role: "OWNER" }).html).toContain("Propietario");
    expect(invitationEmail({ organizationName: "o", inviterName: "i", inviteUrl: "u", role: "ADMIN" }).html).toContain("Administrador");
    expect(invitationEmail({ organizationName: "o", inviterName: "i", inviteUrl: "u", role: "THERAPIST" }).html).toContain("Terapeuta");
  });
});
