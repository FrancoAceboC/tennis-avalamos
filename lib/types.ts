export type Tour = 'ATP' | 'WTA';
export type VoteValue = 'avalo' | 'no_avalo';

export type Member = {
  id: string;
  name: string;
};

export type GroupMemberProgress = {
  id: string;
  name: string;
  voted: number;
  total: number;
  finalized: boolean;
};

export type PlayerResult = {
  memberId: string;
  name: string;
  vote: VoteValue;
};

export type PlayerView = {
  id: number;
  tour: Tour;
  rank: number;
  name: string;
  countryCode: string;
  flag: string;
  myVote: VoteValue | null;
  avaloCount: number | null;
  noAvaloCount: number | null;
  results: PlayerResult[] | null;
};
