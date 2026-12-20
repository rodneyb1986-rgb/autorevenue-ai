// Idempotent seed for the two individually approved Lamar-area outreach drafts.
// This only creates draft records. It never sends email.
const crypto = require('crypto');

const APPROVED_LAMAR_PROSPECTS = [
  {
    id: 'lamar-curless-truck-repair-20261220',
    businessName: 'Curless Truck Repair',
    website: 'https://www.curlesstruckrepair.com/',
    email: 'curlesstruckrepair@gmail.com',
    phone: '(417) 262-1763',
    niche: 'Truck repair',
    source: 'Public business website and directory research',
    sourceUrl: 'https://www.curlesstruckrepair.com/',
    fitScore: 69,
    evidence: 'Public business information identifies diesel and trailer repair and DOT inspections. Preliminary fit score is a prioritization estimate, not a measured SEO audit.',
    outreachDraft: 'Subject: A local search visibility opportunity\n\nHello,\n\nI\'m reaching out from AutoRevenue AI. I came across Curless Truck Repair while researching local businesses in the Lamar area.\n\nYour business offers several specialized services, including diesel and trailer repair and DOT inspections.\n\nI\'d like to offer a complimentary review of how your website appears in Google searches for those services and identify opportunities to attract more local customers.\n\nWould you be interested in seeing what we find?\n\nBest,\nAutoRevenue AI\noutreach@autorevenueai.com'
  },
  {
    id: 'lamar-lamar-truck-tire-20261220',
    businessName: 'Lamar Truck & Tire',
    website: 'https://www.lamartruckandtire.com/',
    email: 'laceymae_94@yahoo.com',
    phone: '(417) 681-0216',
    niche: 'Commercial, farm and industrial tires',
    source: 'Public business website and directory research',
    sourceUrl: 'https://www.lamartruckandtire.com/',
    fitScore: 66,
    evidence: 'Public business information identifies commercial, farm and industrial tire services. Preliminary fit score is a prioritization estimate, not a measured SEO audit.',
    outreachDraft: 'Subject: Helping more local customers find Lamar Truck & Tire\n\nHello,\n\nI\'m reaching out from AutoRevenue AI. I came across Lamar Truck & Tire while researching businesses in the Lamar area.\n\nYour range of services, including commercial, farm, and industrial tires, gives you several opportunities to reach customers searching locally.\n\nI\'d like to offer a complimentary review of your website\'s Google visibility and identify opportunities to bring more relevant traffic to your business.\n\nWould you be interested in seeing the findings?\n\nBest,\nAutoRevenue AI\noutreach@autorevenueai.com'
  }
];

async function seedApprovedLamarProspects(state, saveState) {
  const existing = Array.isArray(state.leads) ? state.leads : [];
  const additions = [];
  for (const prospect of APPROVED_LAMAR_PROSPECTS) {
    const duplicate = existing.find(lead =>
      lead.id === prospect.id ||
      String(lead.website || '').toLowerCase() === prospect.website.toLowerCase() ||
      String(lead.email || '').toLowerCase() === prospect.email.toLowerCase()
    );
    if (!duplicate) {
      const now = new Date().toISOString();
      additions.push({
        ...prospect,
        stage: 'Draft ready',
        nextFollowUp: '',
        notes: 'User approved this exact draft for individual review. No email has been sent. Sending remains manual and requires the dashboard confirmation for this prospect.',
        outreachSentAt: null,
        createdAt: now,
        updatedAt: now
      });
    }
  }
  if (!additions.length) return { added: 0, existing: APPROVED_LAMAR_PROSPECTS.length };
  const next = structuredClone(state);
  next.leads = [...additions, ...(Array.isArray(next.leads) ? next.leads : [])].slice(0, 500);
  next.activity = [
    ...additions.map(lead => ({ message: 'Added approved outreach draft to prospect pipeline: ' + lead.businessName, at: lead.createdAt })),
    ...(Array.isArray(next.activity) ? next.activity : [])
  ].slice(0, 100);
  await saveState(next);
  return { added: additions.length, existing: APPROVED_LAMAR_PROSPECTS.length - additions.length };
}

module.exports = { seedApprovedLamarProspects };
