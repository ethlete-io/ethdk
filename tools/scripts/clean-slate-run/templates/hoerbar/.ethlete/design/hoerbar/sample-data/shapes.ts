export type Series = {
  title: string;
  category: 'hoerspiel' | 'wissen';
  host: string;
  cover: string;
  description: string;
};
export type Episode = {
  title: string;
  series: string;
  number: string;
  duration: string;
  published: string;
  cover: string;
  description: string;
  progress?: string;
};
