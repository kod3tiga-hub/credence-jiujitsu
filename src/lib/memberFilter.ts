/**
 * A filter on one person: an account's id, or `child:` and a child
 * member's id - a child has no account, so their records carry only the member id.
 */
const CHILD = "child:";

/** The filter value naming a person from the member directory. */
export const memberFilterValue = (person: { id: string; child: boolean }) => (person.child ? `${CHILD}${person.id}` : person.id);

/** The child member a filter names, or null when it names an account. */
export const childOfMemberFilter = (member: string): string | null => (member.startsWith(CHILD) ? member.slice(CHILD.length) : null);

/** People in one filter value are joined by this: an adult and the children they look after. */
const LIST = ",";

/** Every person a filter names: one, or an adult first and then their children. */
export const peopleOfMemberFilter = (member: string): string[] => member.split(LIST).filter(Boolean);

/** The filter value naming an adult (their account id) together with their children's member ids. */
export const memberWithChildrenValue = (adult: string, childIds: string[]) => [adult, ...childIds.map((id) => `${CHILD}${id}`)].join(LIST);
