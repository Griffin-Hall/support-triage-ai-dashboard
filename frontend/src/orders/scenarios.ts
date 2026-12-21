export const scenarios = [
  {
    label: 'Standard order',
    sender: 'Maya Chen',
    company: 'Northline Studio',
    city: 'Vancouver, BC',
    subject: 'Can we get these by Friday?',
    body: 'Hi there,\n\nI’m setting up desks for our new hires on Friday afternoon. Do you have 12 mechanical keyboards and 12 wireless mice in stock? Could you get them to our Vancouver office by Friday morning?',
    mode: 'local',
  },
  {
    label: 'Stock shortage',
    sender: 'Avery Patel',
    company: 'Atlas & Co.',
    city: 'Toronto, ON',
    subject: 'Toronto installation on Thursday',
    body: 'Hi team,\n\nOur installers are coming on Thursday. Can you check stock for 14 monitor arms and 24 USB-C cables? We only have one receiving slot in Toronto, so please keep the order together.',
    mode: 'local',
  },
  {
    label: 'Provider outage',
    sender: 'Jordan Ellis',
    company: 'Summit Supply',
    city: 'Seattle, WA',
    subject: 'Seattle office · One delivery, please',
    body: 'Hi there,\n\nCould we order 8 laptop stands and 4 USB-C hubs for our Seattle office? Our building charges for each delivery. Can you send everything together?',
    mode: 'outage',
  },
] as const;
export function message(i: number) {
  const s = scenarios[i];
  return s.body + '\n\nThanks,\n' + s.sender + '\n' + s.company;
}
