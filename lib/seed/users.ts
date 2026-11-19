import type { User } from "@/lib/types";

// The signed-in user is Amanda Yeung. Last-active timestamps sit within the
// 14 days before SEED_NOW (Oct 19, 2026).
export const CURRENT_USER_ID = "u-amanda";

export const USERS: User[] = [
  { id: "u-amanda", name: "Amanda Yeung", email: "amanda.yeung@hotelify.com", role: "Regional Controller", title: "Regional Controller", scope: "all", approvalLimit: 250_000, lastActiveAt: "2026-10-19T08:58:00-04:00", status: "active" },
  { id: "u-marcus", name: "Marcus Bell", email: "marcus.bell@hotelify.com", role: "CFO", title: "Chief Financial Officer", scope: "all", approvalLimit: null, lastActiveAt: "2026-10-18T19:40:00-04:00", status: "active" },
  { id: "u-priya", name: "Priya Raman", email: "priya.raman@hotelify.com", role: "AP Manager", title: "AP Manager", scope: "all", approvalLimit: 50_000, lastActiveAt: "2026-10-19T08:31:00-04:00", status: "active" },
  { id: "u-jordan", name: "Jordan Okafor", email: "jordan.okafor@hotelify.com", role: "AP Clerk", title: "AP Clerk", scope: "all", approvalLimit: 0, lastActiveAt: "2026-10-19T08:47:00-04:00", status: "active" },
  { id: "u-dana", name: "Dana Whitfield", email: "dana.whitfield@hotelify.com", role: "General Manager", title: "General Manager", scope: ["NYC-MID"], approvalLimit: 25_000, lastActiveAt: "2026-10-19T09:12:00-04:00", status: "active" },
  { id: "u-luis", name: "Luis Ortega", email: "luis.ortega@hotelify.com", role: "General Manager", title: "General Manager", scope: ["MIA-RBY"], approvalLimit: 25_000, lastActiveAt: "2026-10-17T16:05:00-04:00", status: "active" },
  { id: "u-hannah", name: "Hannah Cho", email: "hannah.cho@hotelify.com", role: "General Manager", title: "General Manager", scope: ["SFO-UNS"], approvalLimit: 25_000, lastActiveAt: "2026-10-16T13:22:00-04:00", status: "active" },
  { id: "u-theo", name: "Theo Grant", email: "theo.grant@hotelify.com", role: "General Manager", title: "General Manager", scope: ["BOS-HBR"], approvalLimit: 25_000, lastActiveAt: "2026-10-18T10:14:00-04:00", status: "active" },
  { id: "u-renee", name: "Renee Alvarez", email: "renee.alvarez@hotelify.com", role: "General Manager", title: "General Manager", scope: ["AUS-CON"], approvalLimit: 25_000, lastActiveAt: "2026-10-15T09:50:00-04:00", status: "active" },
  { id: "u-sam", name: "Sam Patel", email: "sam.patel@hotelify.com", role: "General Manager", title: "General Manager", scope: ["ORD-APT"], approvalLimit: 25_000, lastActiveAt: "2026-10-14T17:30:00-04:00", status: "active" },
  { id: "u-ortiz", name: "Chef J. Ortiz", email: "j.ortiz@hotelify.com", role: "Department Head", title: "Executive Chef", scope: ["NYC-MID"], approvalLimit: 0, lastActiveAt: "2026-10-18T06:45:00-04:00", status: "active" },
  { id: "u-nina", name: "Nina Brooks", email: "nina.brooks@hotelify.com", role: "Viewer", title: "Auditor", scope: "all", approvalLimit: 0, lastActiveAt: "2026-10-09T11:00:00-04:00", status: "active" },
  { id: "u-claire", name: "Claire Beaumont", email: "claire.beaumont@hotelify.com", role: "General Manager", title: "General Manager", scope: ["CHS-KNG"], approvalLimit: 25_000, lastActiveAt: "2026-10-16T08:20:00-04:00", status: "active" },
  { id: "u-wes", name: "Wes Harlan", email: "wes.harlan@hotelify.com", role: "General Manager", title: "General Manager", scope: ["NSH-GUL"], approvalLimit: 25_000, lastActiveAt: "2026-10-12T15:42:00-04:00", status: "active" },
  { id: "u-maya", name: "Maya Lindqvist", email: "maya.lindqvist@hotelify.com", role: "General Manager", title: "General Manager", scope: ["DEN-LDO"], approvalLimit: 25_000, lastActiveAt: "2026-10-18T12:03:00-04:00", status: "active" },
  { id: "u-andre", name: "Andre Castillo", email: "andre.castillo@hotelify.com", role: "General Manager", title: "General Manager", scope: ["LAX-DTN"], approvalLimit: 25_000, lastActiveAt: "2026-10-13T18:11:00-04:00", status: "active" },
  { id: "u-tessa", name: "Tessa Nguyen", email: "tessa.nguyen@hotelify.com", role: "General Manager", title: "General Manager", scope: ["SAN-GAS"], approvalLimit: 25_000, lastActiveAt: "2026-10-17T10:37:00-04:00", status: "active" },
  { id: "u-owen", name: "Owen Fairbanks", email: "owen.fairbanks@hotelify.com", role: "General Manager", title: "General Manager", scope: ["SEA-PKE"], approvalLimit: 25_000, lastActiveAt: "2026-10-11T14:26:00-04:00", status: "active" },
];
