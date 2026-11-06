import { redirect } from "next/navigation"

/** Segundazo sells used copies: there is no import interest list, only «Guardados». */
export default function ImportInterestPage() {
  redirect("/account/saved")
}
