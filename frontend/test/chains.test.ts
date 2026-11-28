import {describe,it,expect} from "vitest";
import {NETWORKS,getChain} from "../lib/config";

describe("frontend chain configuration",()=>{
  it("defines Polygon Amoy with the expected chain id",()=>expect(NETWORKS["polygon-amoy"].chainId).toBe(80002));
  it("selects polygon-amoy for every chain",()=>expect(getChain("polygon-amoy")).toBe("polygon-amoy"));
  it("always returns polygon-amoy",()=>{expect(getChain(null)).toBe("polygon-amoy");expect(getChain("")).toBe("polygon-amoy");expect(getChain("mainnet")).toBe("polygon-amoy");});
  it("exposes the correct RPC URL",()=>{
    expect(NETWORKS["polygon-amoy"].rpc).toBe("https://rpc-amoy.polygon.technology/");
  });
});
