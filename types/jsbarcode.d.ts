declare module "jsbarcode" {
  interface JsBarcodeOptions {
    format?: string;
    width?: number;
    height?: number;
    displayValue?: boolean;
    margin?: number;
    background?: string;
    lineColor?: string;
    fontSize?: number;
    font?: string;
    textMargin?: number;
  }
  export default function JsBarcode(element: string | SVGElement | HTMLElement, text: string, options?: JsBarcodeOptions): void;
}
