// The business and the limits the tools enforce. Everything the agent may do with money or customers is
// bounded here, in code, not in the prompt.
export const BUSINESS = {
  name: 'Ridgeline Plumbing & Drain',
  about: 'a residential plumber in Columbus, OH with two service vans and an office dispatcher',
  timezone: 'America/New_York',
  office: { name: 'Priya Shah', email: 'office@ridgeline.example' },
  sender: 'Ridgeline Ops Agent <ops@ridgeline.example>',
};

export const LIMITS = {
  creditUsd: 100,          // goodwill credits per customer in 30 days, pending ones included; above this, the owner
  partsOrderUsd: 500,      // parts orders per job, pending ones included, priced from the supplier catalog
  partsQty: 20,
  smsChars: 320,
  reasonChars: 200,
  rescheduleDaysAhead: 30,
};

export const WINDOWS = ['8-10', '10-12', '12-2', '2-4'];
