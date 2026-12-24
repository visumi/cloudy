export type AccessRole = "owner" | "member";
export const INTEGRATIONS_CATEGORY_ID = "__integrations__";
export const MAX_ITEMS_PER_CATEGORY = 500;

export interface MeResponse {
  uid: string;
  email: string;
  name: string | null;
  picture: string | null;
  allowed: boolean;
  role: AccessRole | null;
}

export interface AccessUser {
  email: string;
  role: AccessRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  user: {
    uid: string;
    name: string | null;
    picture: string | null;
    lastLoginAt: string | null;
  } | null;
}

export interface ItemPreview {
  title: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
}

export interface CategoryRef {
  id: string;
  name: string;
  color: string;
}

export interface CategoryRecentItem {
  id: string;
  name: string;
  imageUrl: string | null;
  faviconUrl: string | null;
  createdAt: string;
}

export interface CategorySummary extends CategoryRef {
  itemCount: number;
  recentItems: CategoryRecentItem[];
  isVirtual?: boolean;
  isSystem?: boolean;
}

export interface CategoriesResponse {
  categories: CategorySummary[];
}

export interface CloudyItem {
  id: string;
  name: string;
  url: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  observation: string | null;
  category: CategoryRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemsResponse {
  items: CloudyItem[];
}

export type BulkItemActionPayload =
  | { action: "move"; itemIds: string[]; sourceCategoryId: string; categoryId: string | null }
  | { action: "delete"; itemIds: string[]; sourceCategoryId: string };

export interface BulkItemActionResponse {
  items: CloudyItem[];
  deletedIds: string[];
  categories: CategorySummary[];
}

export interface CategorySuggestion {
  itemId: string;
  categoryId: string | null;
  categoryName: string;
}

export interface SharedCategorySummary {
  id: string;
  name: string;
  color: string;
  itemCount: number;
}

export interface ShareSnapshot {
  id: string;
  createdAt: string;
  categories: SharedCategorySummary[];
}

export interface CreateShareResponse {
  shareId: string;
}

export interface ImportShareResponse {
  categories: CategorySummary[];
}
