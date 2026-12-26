import { TransitionLink } from "../../transition-link";

/** Trail from the Desk root. On the list page "Ceremonies" is the current page. */
export const CeremonyCrumbs = ({ onList = false }: { onList?: boolean }) => (
  <nav aria-label="Breadcrumb" className="ceremony-crumbs">
    <ol>
      <li>
        <TransitionLink to="/desk">Desk</TransitionLink>
      </li>
      <li>
        {onList ? (
          <span aria-current="page">Ceremonies</span>
        ) : (
          <TransitionLink to="/desk/ceremony">Ceremonies</TransitionLink>
        )}
      </li>
    </ol>
  </nav>
);
