export type InfraProduct = "nginx" | "apache" | "envoy" | "caddy" | "java";

export interface InfraDirective {
  relPath: string;
  line: number;
  product: InfraProduct;
  directive: string;
  value: string;
  snippet: string;
}