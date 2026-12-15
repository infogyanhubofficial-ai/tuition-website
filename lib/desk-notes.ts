// Match desk_audit_markers. Rendering never authorizes a financial decision.
const protectedLine = /^(?:\[?Update Request|Added by\s|\[(?:Approved|Declined) by Admin|Commission paid to Priya Mam|\[Desk activity)/i;
export function splitDeskNotes(notes: string) {
  const ordinary: string[] = [], history: string[] = [];
  for (const part of notes.split(/\r?\n|\s*\|\|\s*/)) {
    if (protectedLine.test(part.trim())) history.push(part.trim());
    else ordinary.push(part);
  }
  return { ordinary: ordinary.join("\n").trim(), history };
}

const rupees = (n: number) => "Rs. " + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
function reported(event: { amount: number; at: string }) {
  const when = new Date(event.at).toLocaleString("en-GB", {
    timeZone: "Asia/Kathmandu", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  });
  return event.amount > 0 ? "Payment reported (" + rupees(event.amount) + ") on " + when : "No payment reported";
}

export function deskSummary(notes: string, historyOnly = false) {
  const lines = notes.split(/\n|\s*\|\|\s*/).map(s => s.trim()).filter(Boolean);
  return lines.map((line, i) => {
    if (!protectedLine.test(line)) return historyOnly ? "" : line;
    const resolution = line.match(/^\[(Approved|Declined) by Admin[^\]]*\]\s*(.*)$/i);
    if (resolution) {
      const accepted = resolution[1].toLowerCase() === "approved";
      let payment = "";
      try { payment = JSON.parse(resolution[2]).payment; } catch { /* pre-030 */ }
      const decision = payment === "reject" ? "rejected" : payment === "verify" ? "verified" :
        payment === "correct" ? "corrected and verified" : "";
      return decision ? "Details " + (accepted ? "accepted" : "rejected") + " by Admin; Payment " + decision + " by Admin"
        : accepted ? "Accepted by Admin" : "Rejected by Admin";
    }
    try {
      if (line.startsWith("[Desk activity] ")) {
        const event = JSON.parse(line.slice(16));
        if (event.type === "decision")
          return "Payment " + (event.payment === "verify" ? "verified" : "rejected") + " by Admin (" + rupees(event.amount) + ")";
        return "Added by Priya Mam: " + [reported(event),event.email && "Email to " + event.email,
          event.phone && "Phone to " + event.phone].filter(Boolean).join("; ");
      }
      if (/^Added by Priya Mam/i.test(line) && lines[i+1]?.startsWith("[Desk activity] "))
        return line.split(" — ").slice(1).join(" — ");
      if (/^\[?Update Request/i.test(line)) {
        const body = line.replace(/^\[?Update Request[^\]]*\]\s*(?:—\s*)?/i, "");
        if (body.startsWith("Payment: ")) return "Updated by Priya Mam: " + reported(JSON.parse(body.slice(9)));
        const [changes, reason] = body.split(/ — Note:\s*/);
        const parts = changes.split(" | ").map(c => {
          const m = c.match(/^(Name|Email|Contact|Locked Fee|Paid Fee): .*? → (.*)$/);
          if (!m) return c;
          const label = ({Contact:"Phone","Paid Fee":"Requested paid total","Locked Fee":"Locked fee"} as Record<string,string>)[m[1]] || m[1];
          return label + " to " + (m[2].startsWith("Rs.") ? rupees(Number(m[2].slice(3))) : m[2].replace(/^"|"$/g,"") || "blank");
        });
        const author = line.match(/by ([^·\]]+)/i)?.[1]?.trim() || "Reception";
        return "Updated by " + author + ": " + [...parts,reason].filter(Boolean).join("; ");
      }
    } catch { /* Keep legacy notes readable even if their suffix isn't JSON. */ }
    return line;
  }).filter(Boolean).join("\n");
}
