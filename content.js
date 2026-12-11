const CONTENT = {
  logo: 'Pilo',
  typing: {
    prefix: 'Data',
    words: ['Engineering', 'Management', 'Strategy', 'AI Interfaces'],
  },
  tagline: '10 years’ experience making data easy to collect, use and trust.',
  availability: 'Independent consultant, available for assignments via',
  email: 'henrik@pilo.ai',
  cv: '/henrik_laurentz_cv.pdf',
  footer: {
    company: 'Pilo AI Aktiebolag',
    orgNr: '559612-5376',
    city: 'Stockholm, Sweden',
  },
  sizes: {
    desktop: { logo: '55px', typing: 'clamp(25px, 4.6vw, 39px)', text: '15px', footer: '12px' },
    mobile: { logo: '23px', typing: '12.65px', text: '10px', footer: '9px' },
  },
};

{
  const root = document.documentElement.style;
  for (const [device, sizes] of Object.entries(CONTENT.sizes)) {
    for (const [k, v] of Object.entries(sizes)) root.setProperty(`--${device}-${k}`, v);
  }
}
