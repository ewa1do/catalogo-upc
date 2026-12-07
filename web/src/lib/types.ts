// Contratos de la API (SPEC 02 y 03) tal como los ve el Front.

export type Role = "admin" | "manager";

export interface SessionUser {
  id: number;
  email: string;
  role: Role;
}

// Lo que se guarda en localStorage: la respuesta de POST /auth/login.
export interface Session {
  accessToken: string;
  user: SessionUser;
}

export interface Product {
  id: number;
  upcCode: string;
  upcDescription: string | null;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: string;
  // La API los declara opcionales, aunque al crear ya los iguala a dateAdded y addedBy (SPEC 03).
  updatedDate: string | null;
  addedBy: string;
  modifiedBy: string | null;
}

// El body de POST y PUT. La auditoría y el token nunca se envían (decisiones 1 y 8 de la SPEC 00).
export interface ProductInput {
  upcCode: string;
  upcDescription: string;
  categoryCode: string;
  subCategoryCode: string;
}

export interface Category {
  code: string;
  name: string | null;
}

export interface Subcategory {
  code: string;
  categoryCode: string;
  name: string | null;
}
