// For plain tsc; svelte-check reads the real types from the files.
declare module "*.svelte" {
  import type { Component } from "svelte";
  const component: Component<any, any>;
  export default component;
}
