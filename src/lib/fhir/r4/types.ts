export interface FhirResource {
  resourceType: string;
  id: string;
  [element: string]: unknown;
}
