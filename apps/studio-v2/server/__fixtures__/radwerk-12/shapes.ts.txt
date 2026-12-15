export type Service = { name: string; price: string; minutes: string };
export type Order = {
  customer: string;
  phone: string;
  email: string;
  bike: 'Stadtrad' | 'E-Bike' | 'Rennrad' | 'Kinderrad';
  services: string;
  date: string;
  time: string;
  status: 'offen' | 'in Arbeit' | 'fertig';
  note?: string;
};
