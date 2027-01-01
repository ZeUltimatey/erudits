import { useRouteError } from "react-router-dom";
import { Backdrop, Owl } from "../../game/Art";

const Page = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <div className="landing landing-login">
    <Backdrop />
    <main>
      <div className="landing-join">
        <Owl mood="sad" />
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </main>
  </div>
);

/** Shown instead of a white page when something in the page breaks. The game itself lives on the server. */
export const Crash = () => {
  console.error(useRouteError());
  return (
    <Page title="Kaut kas nogāja greizi" text="Spēle un punkti nav zuduši. Ielādē lapu vēlreiz, un varēsi turpināt.">
      <button className="btn btn-primary btn-big" onClick={() => window.location.reload()}>Ielādēt vēlreiz</button>
    </Page>
  );
};

export const NotFound = () => (
  <Page title="Šādas lapas nav" text="Iespējams, saite ir novecojusi.">
    <a className="btn btn-primary btn-big" href="/">Uz sākumu</a>
  </Page>
);
