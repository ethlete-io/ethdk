import { createDesignServer } from './serve';
import { CheckSketches, openSketchListingAt } from './system/sketch/sketch-checker';

export const checkSketchesHere: CheckSketches = async (request) => {
  const listing = openSketchListingAt(request);

  if (typeof listing === 'string') throw new Error(listing);

  return listing;
};

export const createTestDesignServer = (options: Parameters<typeof createDesignServer>[0]) =>
  createDesignServer({ checkSketches: checkSketchesHere, ...options });
