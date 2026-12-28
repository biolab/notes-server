import {visit} from "unist-util-visit";
import type { Root } from "hast";
import { Expression, parseExpressionAt } from "acorn";
import type { Root as MdRoot } from "mdast";
import type { Expression as EstreeExpression } from "estree";
import type { VFile } from "vfile";
import dict from "@/i18n/dict";

import { LinkList } from "@/types";

const replacements = {
    " -- ": " — ",
    " ...": " …"
};

export const constructReplacer = ({language, extra_replacements}: {language: string, extra_replacements?: [string, string][]}) =>
  (s: string) => Object.entries({...replacements,
    ...(dict[language]?.["text-replacements"] as Record<string, string> | undefined),
    ...(extra_replacements || {})})
    .map(([k, v]) => [k.startsWith("/") && k.endsWith("/") ? new RegExp(k.slice(1, -1), "g") : k, v] as [RegExp | string, string])
    .reduce((value, repl) => value.replaceAll(...repl), s);

export const replacer = ({language, extra_replacements}: {
  language: string,
  extra_replacements?: [string, string][]
}) => () => (tree: MdRoot) => {
  const rep = constructReplacer({language, extra_replacements});
  visit(tree, 'text', textNode => {
    textNode.value = rep(textNode.value);
  });
}


export const addRelativeDir = ({relativeDir, links}: {
  relativeDir: string,
  links?: LinkList | null
}) => () => (tree: Root) => {
  const publisher = relativeDir.split("/")[0];
  const pubStart = `/${publisher}/`;
  const updatedLink = (rawUrl: string) => {
    const noCheck = rawUrl.endsWith("#NO-CHECK");
    const url = noCheck ? rawUrl.slice(0, -9) : rawUrl;
    const link = url.includes(":") && !/https?:\/\//.test(url) ? url
      : /https?:\/\//.test(url) || url.startsWith(pubStart) || url[0] === "#" ? url
      : url.startsWith("//") ? url.slice(1)
      : url.startsWith("/") ? `/${publisher}${url}`
      : `/${relativeDir}/${url}`;
    if (links && !noCheck && (/https?:/.test(link) || link.startsWith("/"))) {
      if (!links[link]) {
        links[link] = new Set<string>();
      }
      links[link].add(relativeDir);
    }
    return link;
  }

  visit(
    tree,
    (node) => ["element", "mdxJsxFlowElement", "mdxJsxTextElement"].includes(node.type),
    (node) => {
      if (!relativeDir) {
        return;
      }
      if (node.type === "element") {
        // `src` can be undefined or mdxJsxAttributeValueExpression (which we don't touch)
        if (typeof node.properties?.src === "string") {
          node.properties.src = updatedLink(node.properties.src);
        }
        if (typeof node.properties?.href === "string") {
          node.properties.href = updatedLink(node.properties.href);
        }
      }
      if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
        node.attributes?.forEach((attr) => {
          if (attr.type === "mdxJsxAttribute"
            && (attr.name === "src" || attr.name === "href")
            &&  typeof attr.value === "string"
          ) {
            attr.value = updatedLink(attr.value);
          }
        });
      }
    }
  );
}

export const forbiddenComponents = ({forbidden}: {
  forbidden: string[];
}) => {
  return () => (tree: Root) => {
    visit(tree, ["mdxJsxFlowElement", "mdxJsxTextElement"], (node) => {
      if ("name" in node
          && typeof node.name === "string"
          && forbidden.includes(node.name)
      ) {
        throw new Error(`<${node.name}> component is invalid here (or everywhere).`);
      }
    });
  };
};

export const rewriteQuestions = () => (tree: Root) => {
  visit(tree, "mdxJsxFlowElement", (node) => {
    if ("name" in node && typeof node.name === "string" && node.name == "Explanation") {
      node.attributes = node.attributes
        .map((attr) => {
          if (attr.type === "mdxJsxAttribute" && attr.name === "after") {
            if (attr.value === "correctOrMaxTrials") {
              return {...attr, value: "done"};
            }
            // While we're here, we might as well validate the value
            if (typeof attr.value !== "string"
                || !["attempt", "correct", "done"].includes(attr.value)
            ) {
              throw new Error(
                "invalid value for `after`; allowed values are null, 'attempt', 'correct' and 'done'"
              );
            }
          }
          return attr;
        });
    }
    else if (node.name == "Question") {
      node.attributes = node.attributes
        .filter((attr) => attr.type !== "mdxJsxAttribute" || attr.name !== "answer")
        .map((attr) =>
          attr.type === "mdxJsxAttribute" && attr.name === "trials"
            ? {...attr, name: "attempts"} : attr
        );

      node.attributes.forEach((attr) => {
        if (attr.type !== "mdxJsxAttribute"
          || attr.name !== "options"
          || !attr.value
          || typeof attr.value === "string"
        ) {
          return;
        }
        let ast: Expression;
        try {
          ast = parseExpressionAt(attr.value.value, 0, {ecmaVersion: "latest"});
        } catch (e) {
          throw new Error(`Failed to parse options: ${attr.value.value}`);
        }
        if (ast.type !== "ArrayExpression") {
          throw new Error(`Invalid options array: ${attr.value.value}`);
        }

        const cleaned = ast.elements.map((el) => {
          if (!el) return null;
          if (el.type === "Literal" && typeof el.value === "string") {
            return el.value.startsWith("*") ? el.value.slice(1).trim() : el.value;
          }
          throw new Error(`Unsupported element type in options: ${el.type}`);
        });

        attr.value.value = JSON.stringify(cleaned);
        const expr = parseExpressionAt(attr.value.value, 0, { ecmaVersion: "latest" });
        attr.value.data = {
          estree: {
            type: "Program",
            sourceType: "module",
            body: [
              {
                type: "ExpressionStatement",
                expression: expr as EstreeExpression
              }
            ]
          }
        };
      });
    }
  });
};

/* Life's too short to try to convince expressive code
    to stop adding frames to terminal windows, so let's just remove them. */
export const removeTerminalFrames = () => {
  return (tree: Root) => {
    visit(tree, 'element', (node) => {
      if (!node.properties?.className) {
        return;
      }
      const className = node.properties.className
      if (Array.isArray(className)) {
        node.properties.className = className.filter(
          (c) => c !== 'is-terminal'
        );
      } else if (typeof className === 'string') {
        node.properties.className = className
          .split(' ')
          .filter((c) => c !== 'is-terminal')
          .join(' ')
      }
    })
  }
}

export const backtickRunScript = () =>
  (tree: Root, file: VFile) => {
    visit(tree, "mdxJsxFlowElement", (node) => {
      if (node.name !== "RunScript" && node.name !== "script") {
        return;
      }
      const start = node.children[0]?.position?.start?.offset;
      const end = node.children[node.children.length - 1]?.position?.end?.offset;
      if (start == null || end == null) {
        return;
      }
      const text = String(file.value).slice(start, end).trim();
      const code = text.startsWith("{`") && text.endsWith("`}")
       ?  text.slice(2, text.length - 2) : text;
      node.name = "RunScript";
      node.children = [];
      node.attributes = [{
        type: "mdxJsxAttribute",
        name: "code",
        value: code
      }];
    });
  }
