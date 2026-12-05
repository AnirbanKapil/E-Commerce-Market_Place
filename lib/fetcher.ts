

type GraphQLDocument = string | { toString(): string };

async function fetchGraphQL<TData, TVariables>(
  query: GraphQLDocument,
  variables?: TVariables,
): Promise<TData> {
  const res = await fetch("/api/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apollo-require-preflight": "true",
    },
    body: JSON.stringify({ query: query.toString(), variables }),
  });

  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message);
  return json.data;
}

export const useCustomFetcher = <TData, TVariables>(query: GraphQLDocument, variables?: TVariables) => {
  return (): Promise<TData> => fetchGraphQL<TData, TVariables>(query, variables);
};

export const createCustomFetcher = <TData, TVariables>(query: GraphQLDocument) =>
  (variables: TVariables): Promise<TData> => fetchGraphQL<TData, TVariables>(query, variables);