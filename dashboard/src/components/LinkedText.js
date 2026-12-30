import React from "react";
import { linkParts, shortLink } from "../lib/links";

// Plain text with any web links in it made clickable (opens a new tab).
const LinkedText = ({ text, className = "" }) => (
  <span className={className}>
    {linkParts(text).map((part, index) =>
      part.href ? (
        <a
          key={index}
          href={part.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
          className="text-primary underline-offset-2 hover:underline"
          title={part.href}
        >
          {shortLink(part.href)}
        </a>
      ) : (
        <React.Fragment key={index}>{part.text}</React.Fragment>
      )
    )}
  </span>
);

export default LinkedText;
