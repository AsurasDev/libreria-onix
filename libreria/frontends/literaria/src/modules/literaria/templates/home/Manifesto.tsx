const Manifesto = ({ text }: { text: string }) => (
  <section className="manifesto" id="manifiesto">
    <div className="manifesto__cite">Manifiesto — § I</div>
    <p className="manifesto__quote">{text}</p>
  </section>
)

export default Manifesto
