/** A flag that is on while `during` runs its work, and off again also when that throws. */
export const createQuietRun = () => {
  let isOn = false;

  return {
    isOn: () => isOn,
    during: (work: () => void) => {
      isOn = true;
      try {
        work();
      } finally {
        isOn = false;
      }
    },
  };
};
