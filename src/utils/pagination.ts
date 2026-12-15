export const MOBILE_PAGE_SIZE = 25;

export interface PaginationResult<T> {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  slice: T[];
}

export function getPaginationSlice<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number = MOBILE_PAGE_SIZE
): PaginationResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const clampedPage = Math.min(Math.max(1, Math.floor(requestedPage || 1)), totalPages);
  const startIndex = (clampedPage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);
  return {
    page: clampedPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    slice: items.slice(startIndex, endIndex),
  };
}
