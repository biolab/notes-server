import React, { JSX } from "react";
import * as runtime from 'react/jsx-runtime';
import { MDXProvider } from '@mdx-js/react';

import { AnswersInBook } from "@/api/quiz";
import { determineQuestionType } from "@/utils/questions";
import { Explanation, IExplanation } from "@/components/Quiz/Explanation";

import Question, { QuizPropsBase } from "./Quiz/Question";
import { Quiz } from "@/components/Quiz/Quiz";
import Image from "./Image";
import { ExpandingSideImg, Sidenote } from "@/components/Book/Sidenote";
import { CodeTab, CodeTabs } from "@/components/Book/CodeTabs";


export interface QuestionProps extends QuizPropsBase {
  id?: string;
  longtext?: boolean;
  upload?: boolean;
  uploads?: boolean;
  accept?: string;
  ungraded?: boolean;
  scorer?: (option: string) => (boolean | undefined);
  points?: number;
  attempts?: number;
}

const Video = ({src, allow, width}: {
  src: string,
  allow?: string | undefined,
  width?: "full" | "expand" | "overlay" | undefined
}) => {
  if (src.startsWith("https:")) {
    return (
      <div className="youtube-video">
        <iframe
          width="853"
          height="480"
          src={src}
          allow={allow}
          allowFullScreen
          title="Embedded video"
        />
      </div>
    );
  }

  const videoRef = React.useRef<HTMLVideoElement>(null);

  const close = () => {
    videoRef.current?.pause();
    setPlaying(false);
  };

  const [playing, setPlaying] = React.useState(false);

  const backgroundRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (playing) {
      backgroundRef.current?.focus();
    }
  }, [playing]);

  const className =
    width === "full" || width === "expand" && playing ? "full-width"
      : width === "overlay" ? `video-overlay ${playing ? "visible" : ""}`
        : undefined;
  return (
    <div
      className={className}
    >
      <div
        className="video-overlay-background"
        ref={backgroundRef}
        tabIndex={-1}
        onClick={close}
        onBlur={() => {
          if (playing) {
            requestAnimationFrame(() => backgroundRef.current?.focus());
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      />
      <button
        className="video-overlay-close"
        onClick={close}
        aria-label="Close video"
        title="Close video"
      >
        ×
      </button>
      <video
        ref={videoRef}
        controls playsInline
        onPlay={() => setPlaying(true)}
      >
        <source src={src} type="video/mp4"/>
      </video>
    </div>
  );
}

export const MdxContent = ({content, chapterId, bookId, t, env, allAnswers}: {
  content: string;
  bookId?: number;
  chapterId?: number;
  t: (key: string) => string;
  env?: Record<string, any>;
  allAnswers?: AnswersInBook;
}) => {
  React.useEffect(() => {
    const resize = (img: HTMLImageElement) => {
      // Set only maxHeight to avoid overriding maxWidth set to images in side columns
      img.style.maxHeight = `${img.naturalHeight / 2}px`;
    };

    const images = document.querySelectorAll<HTMLImageElement>("img.retina");
    images.forEach(img => {
      if (img.complete) {
        resize(img);
      }
      else {
        img.addEventListener("load", () => resize(img), {once: true});
      }
    });
  }, []);

  if  (!content) {
    return;
  }

  const components = {
    Question: (props: QuestionProps) => {
      if (chapterId === undefined || bookId === undefined) {
        throw new Error("Questions can appear only in chapters");
      }
      const {
        scorer, options, ungraded,
        longtext, upload, uploads, points, attempts, id, question,
        accept,
        ...restProps
      } = props;

      const type = determineQuestionType({options, longtext, upload, uploads});

      const usersAnswers = allAnswers
        ?.map(({answers, ...rest}) => (
          {...rest, answers: answers[id || question]}))
        .filter(({answers}) => answers && answers.length > 0);

      return (
        <Question
          {...restProps}
          question={question}
          id={id || question}
          type={type}
          scorer={scorer}
          options={options}
          usersAnswers={usersAnswers}
        />
      );
    },

    Explanation: (props: IExplanation) => <Explanation {...props} />,
    Quiz,

    Sidenote,
    SideNote: Sidenote,
    ExpandingSideImg,

    CodeTabs, CodeTab,

    FullWidth: ({children}: {children: React.ReactNode}) =>
      <div className="full-width">
        {children}
      </div>,

    WidgetIframe: ({src, width, height, className}: {
      src: string,
      width?: string,
      height?: string,
      className?: string
    }) => {
      const [show, setShow] = React.useState(false);
      React.useEffect(() => { setShow(true); }, []);
      return (
        <>
          {show && (
            <iframe
              className={`widget-iframe ${className ?? ""}`}
              allow="clipboard-write"
              width={width || "100%"}
              height={height || "900px"}
              src={src}
              style={{zoom: 1}}
            />
          )}
        </>
      );
    },

    ReplayImg: ({src, alt}: {src: string; alt?: string}) => {
      const [_src, setSrc] = React.useState(src ? src + "?" : null);
      const replay = React.useCallback(() => {
        setSrc(
          (s: string | null) => `${s?.split("?")[0]}?${Math.random()}`
        );
      }, []);

      if (!_src) {
        throw new Error("ReplayImg has missing src prop");
      }
      return (
        <>
          <Image className="replay-img" src={_src} alt={alt}/>
          <a className="replay-img-button" onClick={replay}>
            {t("chapter.replay")}
          </a>
        </>
      );
    },

    Video,
    YouTube: ({embedId}: {embedId: string}) =>
      <Video
        src={`https://www.youtube.com/embed/${embedId}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      />,

    ArnesVideo: ({embedId}: {embedId: string}) =>
      <Video src={`https://video.arnes.si/en/embed/${embedId}`} />,

    CcByNcNd: () =>
      <img src="/icons/cc-by-nc-nd.png" alt="CC BY-NC-ND" /> /* eslint-disable-line @next/next/no-img-element */,

    QuizSection: ({title, children}: {
      title: string;
      children?: JSX.Element | JSX.Element[];
    }) =>
      <div className="quiz-section">
        {title && <h2>{title}</h2> }
        {children}
      </div>,

    RunScript: ({code}: {code: string}) => {
      React.useEffect(() => {
        if (window === undefined) {
          return;
        }
        try {
          eval(code);
        } catch (err) {
          console.error("RunScript error:", err);
        }
      }, [code])
      return null;
    },
  }

  const fn = new Function('mdx', 'env',
    (env ? `const { ${Object.keys(env).join(', ')} } = env;\n`: "")
    + content
  );
  const { default: Content } = fn({
    jsxs: runtime.jsxs,
    jsx: runtime.jsx,
    Fragment: runtime.Fragment,
    useMDXComponents: () => components,
  },
  env ?? {});
  return (
    <MDXProvider>
      <Content components={components}/>
    </MDXProvider>
  );
};
