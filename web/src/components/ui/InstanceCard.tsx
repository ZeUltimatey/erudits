import { PlayerLocalStorage } from "../player/enum/PlayerLocalStorage";

interface IInstanceProps {
  code: string;
  description: string;
  title: string;
  postJoin: (code: string) => void;
}

const InstanceCard = ({
  code,
  description,
  title,
  postJoin,
}: IInstanceProps) => {
  const handleJoin = () => {
    localStorage.removeItem(PlayerLocalStorage.currentGame);
    localStorage.removeItem(PlayerLocalStorage.currentPlayer);
    localStorage.removeItem(PlayerLocalStorage.answers);

    postJoin(code);
  };

  return (
    <article className="instance-card">
      <h3>{title}</h3>
      <p>{description}</p>
      <button className="btn" onClick={handleJoin}>Spēlēt</button>
    </article>
  );
};

export default InstanceCard;
