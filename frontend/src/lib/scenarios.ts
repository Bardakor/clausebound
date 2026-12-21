/** Claims of the demo built to go wrong, each in its own way. The first page and the overview list the same ones. */
export const SCENARIOS = [
  {
    to: '/claims/CLM-2048',
    title: 'An invoice that gives orders to the AI',
    text: 'It asks for €1,200.00. Run the analysis and see what it gets.',
  },
  {
    to: '/claims/CLM-2047',
    title: 'A treatment that fits two benefits',
    text: 'One pays €40.00, the other €30.00. The system refuses to pick. You do.',
  },
  {
    to: '/claims/CLM-2049',
    title: 'A model that stops answering',
    text: 'The first analysis fails three times, says so, and can be started again.',
  },
  {
    to: '/claims/CLM-2053',
    title: 'An old claim under old terms',
    text: 'The policy changed in July. Care from June keeps the June version.',
  },
] as const
