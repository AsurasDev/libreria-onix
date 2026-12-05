import label from "coverage-loader-dependency"

export function choose(enabled: boolean): string {
  return enabled ? label : "off"
}
