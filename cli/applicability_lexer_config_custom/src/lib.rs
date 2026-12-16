/*********************************************************************
 * Copyright (c) 2025 Boeing
 *
 * This program and the accompanying materials are made
 * available under the terms of the Eclipse Public License 2.0
 * which is available at https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Boeing - initial API and implementation
 **********************************************************************/
use applicability_lexer_base::{
    comment::{
        code_block::{EndCodeBlock, StartCodeBlock},
        multi_line::{EndCommentMultiLine, StartCommentMultiLine},
        single_line::{
            EndCommentSingleLineTerminated, StartCommentSingleLineNonTerminated,
            StartCommentSingleLineTerminated,
        },
    },
    default::DefaultApplicabilityLexer,
};
use memchr::memmem;
use nom::{AsChar, Input};

pub struct ApplicabilityCustomLexerConfig {
    start_comment_finder: memmem::Finder<'static>,
    end_comment_finder: memmem::Finder<'static>,
    start_comment_tag: String,
    end_comment_tag: String,
}

impl DefaultApplicabilityLexer for ApplicabilityCustomLexerConfig {
    fn is_default() -> bool {
        true
    }
}

impl ApplicabilityCustomLexerConfig {
    pub fn new(start: &str, end: &str) -> Self {
        Self {
            start_comment_finder: memmem::Finder::new(start).into_owned(),
            end_comment_finder: memmem::Finder::new(end).into_owned(),
            start_comment_tag: start.to_owned(),
            end_comment_tag: end.to_owned(),
        }
    }

    fn is_terminated_mode(&self) -> bool {
        !self.start_comment_tag.is_empty() && !self.end_comment_tag.is_empty()
    }

    fn is_non_terminated_mode(&self) -> bool {
        !self.start_comment_tag.is_empty() && self.end_comment_tag.is_empty()
    }
}

impl Default for ApplicabilityCustomLexerConfig {
    fn default() -> Self {
        Self::new("", "")
    }
}

impl StartCommentSingleLineTerminated for ApplicabilityCustomLexerConfig {
    fn is_start_comment_single_line_terminated<I>(&self, input: I::Item) -> bool
    where
        I: Input,
        I::Item: nom::AsChar,
    {
        self.is_terminated_mode()
            && self
                .start_comment_tag
                .chars()
                .next()
                .is_some_and(|ch| input.as_char() == ch)
    }

    fn start_comment_single_line_terminated_position<I>(&self, input: &I) -> Option<usize>
    where
        I: Input + nom::AsBytes,
    {
        self.is_terminated_mode()
            .then(|| self.start_comment_finder.find(input.as_bytes()))
            .flatten()
    }

    fn has_start_comment_single_line_terminated_support(&self) -> bool {
        self.is_terminated_mode()
    }

    fn start_comment_single_line_terminated_tag(&self) -> &str {
        if self.is_terminated_mode() {
            &self.start_comment_tag
        } else {
            ""
        }
    }
}

impl EndCommentSingleLineTerminated for ApplicabilityCustomLexerConfig {
    fn is_end_comment_single_line<I>(&self, input: I::Item) -> bool
    where
        I: Input,
        I::Item: AsChar,
    {
        self.is_terminated_mode()
            && self
                .end_comment_tag
                .chars()
                .next()
                .is_some_and(|ch| input.as_char() == ch)
    }

    fn end_comment_single_line_position<I>(&self, input: &I) -> Option<usize>
    where
        I: Input + nom::AsBytes,
    {
        self.is_terminated_mode()
            .then(|| self.end_comment_finder.find(input.as_bytes()))
            .flatten()
    }

    fn has_end_comment_single_line_terminated_support(&self) -> bool {
        self.is_terminated_mode()
    }

    fn end_comment_single_line_tag(&self) -> &str {
        if self.is_terminated_mode() {
            &self.end_comment_tag
        } else {
            ""
        }
    }
}

impl StartCommentSingleLineNonTerminated for ApplicabilityCustomLexerConfig {
    fn is_start_comment_single_line_non_terminated<I>(&self, input: I::Item) -> bool
    where
        I: Input,
        I::Item: AsChar,
    {
        self.is_non_terminated_mode()
            && self
                .start_comment_tag
                .chars()
                .next()
                .is_some_and(|ch| input.as_char() == ch)
    }

    fn start_comment_single_line_non_terminated_position<I>(&self, input: &I) -> Option<usize>
    where
        I: Input + nom::AsBytes,
    {
        self.is_non_terminated_mode()
            .then(|| self.start_comment_finder.find(input.as_bytes()))
            .flatten()
    }

    fn has_start_comment_single_line_non_terminated_support(&self) -> bool {
        self.is_non_terminated_mode()
    }

    fn start_comment_single_line_non_terminated_tag(&self) -> &str {
        if self.is_non_terminated_mode() {
            &self.start_comment_tag
        } else {
            ""
        }
    }
}

impl StartCommentMultiLine for ApplicabilityCustomLexerConfig {
    fn is_start_comment_multi_line<I>(&self, input: I::Item) -> bool
    where
        I: Input,
        I::Item: AsChar,
    {
        self.is_terminated_mode()
            && self
                .start_comment_tag
                .chars()
                .next()
                .is_some_and(|ch| input.as_char() == ch)
    }

    fn start_comment_multi_line_position<I>(&self, input: &I) -> Option<usize>
    where
        I: Input + nom::AsBytes,
    {
        self.is_terminated_mode()
            .then(|| self.start_comment_finder.find(input.as_bytes()))
            .flatten()
    }

    fn start_comment_multi_line_tag(&self) -> &str {
        if self.is_terminated_mode() {
            &self.start_comment_tag
        } else {
            ""
        }
    }

    fn has_start_comment_multi_line_support(&self) -> bool {
        self.is_terminated_mode()
    }
}

impl EndCommentMultiLine for ApplicabilityCustomLexerConfig {
    fn is_end_comment_multi_line<I>(&self, input: I::Item) -> bool
    where
        I: Input,
        I::Item: AsChar,
    {
        self.is_terminated_mode()
            && self
                .end_comment_tag
                .chars()
                .next()
                .is_some_and(|ch| input.as_char() == ch)
    }

    fn end_comment_multi_line_position<I>(&self, input: &I) -> Option<usize>
    where
        I: Input + nom::AsBytes,
    {
        self.is_terminated_mode()
            .then(|| self.end_comment_finder.find(input.as_bytes()))
            .flatten()
    }

    fn end_comment_multi_line_tag(&self) -> &str {
        if self.is_terminated_mode() {
            &self.end_comment_tag
        } else {
            ""
        }
    }

    fn has_end_comment_multi_line_support(&self) -> bool {
        self.is_terminated_mode()
    }
}

impl StartCodeBlock for ApplicabilityCustomLexerConfig {
    fn is_start_code_block<I>(&self, _input: I::Item) -> bool
    where
        I: Input,
        I::Item: AsChar,
    {
        false
    }

    fn has_start_code_block_support(&self) -> bool {
        false
    }

    fn start_code_block_tag<'x>(&self) -> &'x str {
        ""
    }
}

impl EndCodeBlock for ApplicabilityCustomLexerConfig {
    fn is_end_code_block<I>(&self, _input: I::Item) -> bool
    where
        I: Input,
        I::Item: AsChar,
    {
        false
    }

    fn has_end_code_block_support(&self) -> bool {
        false
    }

    fn end_code_block_tag<'x>(&self) -> &'x str {
        ""
    }
}
