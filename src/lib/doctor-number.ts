/** Short public doctor number, e.g. 42 becomes "DR-0042". */
export const formatDoctorNumber = (value: number) => `DR-${String(value).padStart(4, "0")}`;
