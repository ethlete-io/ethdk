import type { Series } from './shapes';
import coverNachtschicht from './media/nachtschicht-cover.svg';
import coverKosmosKompakt from './media/kosmos-kompakt-cover.svg';
import coverDasAlteHaus from './media/das-alte-haus-cover.svg';
import coverKopfsache from './media/kopfsache-cover.svg';
import coverTiefsee from './media/tiefsee-cover.svg';

export default {
  nachtschicht: {
    title: 'Nachtschicht',
    category: 'hoerspiel',
    host: 'Ensemble Funkhaus Nord',
    cover: coverNachtschicht,
    description: 'Ein Krankenhaus bei Nacht, eine Pflegerin und Patienten, die mehr wissen, als sie sagen.',
  },
  'kosmos-kompakt': {
    title: 'Kosmos kompakt',
    category: 'wissen',
    host: 'Dr. Lena Brandt',
    cover: coverKosmosKompakt,
    description: 'Astronomie in zwanzig Minuten: Sterne, Planeten und die großen Fragen, ruhig erklärt.',
  },
  'das-alte-haus': {
    title: 'Das alte Haus',
    category: 'hoerspiel',
    host: 'Theater am Hafen',
    cover: coverDasAlteHaus,
    description: 'Drei Geschwister erben ein Haus an der Küste und finden die Briefe ihrer Großmutter.',
  },
  kopfsache: {
    title: 'Kopfsache',
    category: 'wissen',
    host: 'Jonas Weber',
    cover: coverKopfsache,
    description: 'Psychologie des Alltags: warum wir vergessen, aufschieben und trotzdem weitermachen.',
  },
  tiefsee: {
    title: 'Tiefsee',
    category: 'wissen',
    host: 'Mara Olsen',
    cover: coverTiefsee,
    description: 'Expeditionen in die dunkelsten Zonen der Ozeane und die Tiere, die dort leben.',
  },
} satisfies Record<string, Series>;
